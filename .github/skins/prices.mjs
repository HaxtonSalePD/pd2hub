// Keeps skins.json up to date: every skin that has been on PD2Hub, and what Steam asks for it in each
// condition. build.mjs makes the pages out of it. Runs once a week (.github/workflows/skin-pages.yml).
//   node .github/skins/prices.mjs [minutes]   stops after that long; the oldest prices are asked first
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const API = 'https://pd2hub-backend.onrender.com';
const FILE = new URL('./skins.json', import.meta.url);
const CONDITIONS = ['Mint-Condition', 'Lightly-Marked', 'Broken-In', 'Well-Used', 'Battle-Worn'];
const GAP_MS = 3500; // Steam refuses more than about 20 questions a minute
const REFUSED_WAIT_MS = 90 * 1000;
const giveUpAt = Date.now() + (Number(process.argv[2]) || 45) * 60 * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const skins = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : [];
// One line per skin, so the changes stay readable
const save = () => writeFileSync(FILE, `[\n${skins.map(s => JSON.stringify(s)).join(',\n')}\n]\n`);

async function ask(path) {
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const r = await fetch(API + path, { signal: AbortSignal.timeout(90 * 1000) }); // it may have to wake up
            if (r.ok) return await r.json();
        } catch {}
        await sleep(10 * 1000);
    }
    throw new Error(`No answer from the server: ${path}`);
}

// --- WHICH SKINS ---
// Only what everybody can see on the site anyway, and nothing about who listed it
const found = [];
for (let page = 0; page < 50; page++) {
    const listings = await ask(`/api/listings?page=${page}`);
    found.push(...listings.map(l => ({ name: l.itemName, fullName: l.marketName, condition: l.condition, rarity: l.rarity, color: l.rarityColor, image: l.imageUrl, imageLarge: l.imageLargeUrl })));
    if (listings.length < 100) break;
}
const prizes = [...((await ask('/api/giveaway')).prizes || []), ...(await ask('/api/wheel')).prizes];
found.push(...prizes.filter(p => p.image).map(p => ({ ...p, fullName: p.marketName })));
// How Steam writes the name with a condition: "NAME, {}", but a few have a stray space, "NAME , {}"
const patternOf = (name, fullName, condition) =>
    (condition && fullName?.includes(condition) ? fullName.replace(/,\s*Stat Boost\s*$/, '').replace(condition, '{}') : `${name}, {}`);
for (const { name, fullName, condition, rarity, color, image, imageLarge } of found) {
    if (!name || !image) continue;
    const known = skins.find(s => s.name === name);
    if (known) {
        // Written differently than thought: what was asked under the old name is worth nothing
        if (known.worn && condition && fullName && (known.pattern || `${name}, {}`) !== patternOf(name, fullName, condition)) known.prices = {};
        if (known.worn && condition && fullName) known.pattern = patternOf(name, fullName, condition);
        known.rarity ??= rarity;
        known.imageLarge ??= imageLarge;
        continue;
    }
    // Armor skins and some others have no conditions
    skins.push({ name, rarity: rarity || null, color: color || null, image, imageLarge: imageLarge || null, worn: !!condition, pattern: condition ? patternOf(name, fullName, condition) : null, prices: {}, since: new Date().toISOString().slice(0, 10) });
}
skins.sort((a, b) => a.name.localeCompare(b.name));
save();
console.log(`${skins.length} skins`);

// --- WHAT THEY COST ---
// prices: { "Mint-Condition": { cents, on }, "Mint-Condition, Stat Boost": … }; cents is null if nobody sells it
const versions = skin => (skin.worn ? CONDITIONS.flatMap(c => [c, `${c}, Stat Boost`]) : ['']);
const wanted = skins.flatMap(skin => versions(skin).map(version => ({ skin, version })))
    .sort((a, b) => (a.skin.prices[a.version]?.on || '').localeCompare(b.skin.prices[b.version]?.on || '')
        || a.version.includes('Stat Boost') - b.version.includes('Stat Boost'));
let asked = 0;
let refused = 0;
let troubles = 0; // in a row
for (const { skin, version } of wanted) {
    if (Date.now() > giveUpAt || refused >= 5 || troubles >= 20) break;
    const today = new Date().toISOString().slice(0, 10);
    if (skin.prices[version]?.on === today) continue;
    const fullName = version ? (skin.pattern || `${skin.name}, {}`).replace('{}', () => version) : skin.name;
    let data = null;
    try {
        const r = await fetch(`https://steamcommunity.com/market/priceoverview/?appid=218620&currency=1&market_hash_name=${encodeURIComponent(fullName)}`,
            { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'pd2hub/1.0' } });
        if (r.status === 429) {
            refused++;
            console.log('Steam refuses for now, waiting');
            await sleep(REFUSED_WAIT_MS);
            continue;
        }
        // If nobody sells it, Steam says "success" without a price. Anything else is trouble at Steam.
        data = r.ok ? await r.json() : null;
    } catch {}
    if (data?.success !== true) {
        troubles++;
        await sleep(GAP_MS);
        continue; // the old price stays
    }
    troubles = 0;
    const price = /\$([\d,]+)\.(\d{2})/.exec(data.lowest_price || '');
    skin.prices[version] = { cents: price ? Number(price[1].replaceAll(',', '')) * 100 + Number(price[2]) : null, on: today };
    if (++asked % 20 === 0) { save(); console.log(`${asked} of ${wanted.length} prices`); }
    await sleep(GAP_MS);
}
save();
console.log(`Asked Steam for ${asked} of ${wanted.length} prices${refused ? `, refused ${refused} times` : ''}.`);
