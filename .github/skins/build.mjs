// Makes the skin pages out of skins.json (see prices.mjs): skins/<skin>.html, the overview skins.html,
// skins/list.js (which skins have a page) and their lines in sitemap.xml.
//   node .github/skins/build.mjs
// The top bar, the footer and the version numbers come from market.html, so run it again after those
// change; publish.sh does that by itself. Never edit the pages it makes, only this file.
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const write = (path, text) => writeFileSync(new URL(path, root), text);
const SITE = 'https://pd2hub.github.io';
const CONDITIONS = ['Mint-Condition', 'Lightly-Marked', 'Broken-In', 'Well-Used', 'Battle-Worn'];
const OLD_PICTURES = 'https://community.cloudflare.steamstatic.com/';
const PICTURES = 'https://community.steamstatic.com/';

const market = read('market.html');
const part = pattern => {
    const found = pattern.exec(market);
    if (!found) throw new Error(`market.html has no ${pattern}`);
    return found[0];
};
const header = part(/ {4}<header class="topbar">[\s\S]*?<\/header>\n/).replace(' class="active" aria-current="page"', ' class="active"');
const footer = part(/ {4}<footer class="site-foot">[\s\S]*?<\/footer>\n/);
const siteCss = part(/site\.css\?v=\d+/);
const mainJs = part(/main\.js\?v=\d+/);
const policy = part(/<meta http-equiv="Content-Security-Policy"[^>]*>/).replace("base-uri 'none'", "base-uri 'self'");

const safe = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const usd = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const slugOf = name => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const picture = url => url.replace(OLD_PICTURES, PICTURES);

// What the seller keeps on Steam: 5% for Steam and 10% for the publisher on top, at least a cent each
// (the same rule as the calculator in home.js)
function kept(paid) {
    const fee = (k, part) => Math.max(1, Math.floor(k / part));
    let k = Math.ceil(paid / 1.15) + 2;
    while (k > 0 && k + fee(k, 20) + fee(k, 10) > paid) k--;
    return Math.max(k, 0);
}

// "CAR-4 RIFLE | Danger Ahead" -> how people write it, for titles and sentences: "CAR-4 Rifle"
const calm = weapon => weapon.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase())
    .replace(/\b(Car|Amr|Ksp|Gsps|Hrl|Mp|Jp|Ak|Amcar|Rpk|Ap|Saw|Uar|Ump)(?=\d|\b)/g, short => short.toUpperCase())
    .replace(/(\d)g\b/g, '$1G');

const skins = JSON.parse(read('.github/skins/skins.json')).map(s => {
    const at = s.name.indexOf(' | ');
    const weapon = at < 0 ? '' : s.name.slice(0, at);
    const title = at < 0 ? s.name : s.name.slice(at + 3);
    const rows = s.worn ? CONDITIONS.map(c => ({ name: c, plain: s.prices[c], boost: s.prices[`${c}, Stat Boost`] })) : [{ name: '', plain: s.prices[''] }];
    const known = rows.filter(r => r.plain?.cents > 0);
    const dates = Object.values(s.prices).map(p => p.on).sort();
    return { ...s, slug: slugOf(s.name), weapon, calmWeapon: calm(weapon), title, rows, known, low: Math.min(...known.map(r => r.plain.cents)), checked: dates.at(-1) || null };
});
// Two names that only differ in signs get a number; the one that came first keeps the plain address
const taken = new Set();
for (const s of [...skins].sort((a, b) => a.since.localeCompare(b.since) || a.name.localeCompare(b.name))) {
    const plain = s.slug || 'skin';
    for (let n = 2; taken.has(s.slug) || !s.slug; n++) s.slug = `${plain}-${n}`;
    taken.add(s.slug);
}
const unchecked = s => s.rows.every(r => !r.plain);

function page({ path, title, description, image, data, body, extra = '', scripts = [] }) {
    const address = `${SITE}/${path}`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <!-- Made by .github/skins/build.mjs. Don't edit this file: changes here are lost. -->
    <meta charset="UTF-8">
    ${policy}
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <base href="/">
    <title>${safe(title)}</title>
    <meta name="description" content="${safe(description)}">
    <link rel="canonical" href="${address}">
    <script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
    <meta property="og:type" content="website">
    <meta property="og:title" content="${safe(title)}">
    <meta property="og:description" content="${safe(description)}">
    <meta property="og:image" content="${safe(image)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta property="og:url" content="${address}">
    <link rel="icon" href="favicon.svg" type="image/svg+xml">
    <link rel="preload" href="fonts/stick-no-bills.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="${siteCss}">
    <link rel="stylesheet" href="skin.css?v=2">
    <script defer src="${mainJs}"></script>
${scripts.map(s => `    <script defer src="${s}"></script>\n`).join('')}    <script src="theme.js"></script>
</head>
<body>
    <a class="skip-link" href="${path}#main">Skip to content</a>

${header}
    <main id="main"${extra}>
${body}
    </main>

    <div id="toast" class="toast" role="status" aria-live="polite"></div>

${footer}</body>
</html>
`;
}

const crumbs = steps => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: steps.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(path ? { item: `${SITE}/${path}` } : {}) })) });
const rarityClass = s => `rarity-${(s.rarity || 'common').toLowerCase()}`;

function tile(s) {
    const src = s.imageLarge ? `${picture(s.imageLarge)}/256x128` : picture(s.image);
    return `<a class="skin-tile ${rarityClass(s)}" href="skins/${s.slug}.html"><img src="${safe(src)}" width="256" height="128" loading="lazy" alt="">`
        + `<strong>${safe(s.title)}</strong><span>${safe(s.weapon || s.rarity || '')}</span>`
        + `<span>${s.known.length ? `from ${usd(s.low)} on Steam` : unchecked(s) ? 'price not checked yet' : 'none on Steam right now'}</span></a>`;
}

function skinPage(s) {
    const what = s.weapon ? `the ${s.calmWeapon}` : 'PAYDAY 2';
    const full = s.weapon ? `${s.title} (${s.calmWeapon})` : s.title;
    const cell = p => (!p ? '<span class="muted">not checked yet</span>' : p.cents === null ? '<span class="muted">nobody sells one</span>' : usd(p.cents));
    const high = [...s.known].sort((a, b) => b.plain.cents - a.plain.cents)[0];
    const cheap = [...s.known].sort((a, b) => a.plain.cents - b.plain.cents)[0];
    const sentence = unchecked(s) ? `What ${s.title} costs on Steam in every condition, and who trades it on PD2Hub.`
        : s.known.length === 0 ? `Nobody is selling ${s.title} on the Steam market right now.`
        : !s.worn ? `On the Steam market, ${s.title} costs ${usd(cheap.plain.cents)}.`
        : high.plain.cents === cheap.plain.cents ? `On the Steam market, ${s.title} costs ${usd(cheap.plain.cents)}${s.known.length > 1 ? ' in every condition that is for sale' : ` in ${cheap.name}`}.`
        : `On the Steam market, ${s.title} costs between ${usd(cheap.plain.cents)} (${cheap.name}) and ${usd(high.plain.cents)} (${high.name}).`;
    const floor = s.known.length > 0 && s.low <= 3
        ? ` $0.03 is the lowest price Steam allows, and only $0.01 of it reaches the seller. <a href="sell-cheap-payday-2-skins.html">What to do with skins worth 3 cents</a>` : '';
    const boosts = s.rows.some(r => r.boost?.cents > 0);
    const others = [
        ...skins.filter(o => o !== s && s.weapon && o.weapon === s.weapon),
        ...skins.filter(o => o !== s && o.weapon !== s.weapon && o.title === s.title)
    ];
    const near = others.length >= 3 ? others : [...others, ...skins.filter(o => o !== s && !others.includes(o) && o.rarity === s.rarity)];
    return page({
        path: `skins/${s.slug}.html`,
        title: `${s.title}${s.weapon ? ` ${s.calmWeapon}` : ''}: PAYDAY 2 Skin Price | PD2Hub`,
        description: `What the PAYDAY 2 skin ${full} costs on Steam${s.worn ? ' in every condition' : ''}, what a seller keeps after fees, and who trades it right now.`,
        image: picture(s.imageLarge || s.image),
        data: crumbs([['Market', 'market.html'], ['Skin prices', 'skins.html'], [s.title]]),
        extra: ` data-skin="${safe(s.name)}"`,
        scripts: ['skin.js?v=1'],
        body: `        <div class="room-head at-market">
            <div class="wrap page-head">
                <div>
                    <p class="crumb"><a href="market.html">Market</a> / <a href="skins.html">Skin prices</a></p>
                    <h1>${s.weapon ? `<span class="skin-weapon">${safe(s.weapon)}</span> ` : ''}${safe(s.title)}</h1>
                    <p>${safe(sentence)}</p>
                </div>
            </div>
            <div class="wall"><span class="door door-bottom"></span></div>
        </div>

        <div class="wrap page-end">
            <div class="skin-top">
                <div class="skin-lamp ${rarityClass(s)}">
                    ${s.rarity ? `<span class="rarity-tag">${s.rarity}</span>` : ''}
                    <img src="${safe(picture(s.imageLarge || s.image))}" width="600" height="300" alt="${safe(`${s.title} skin${s.weapon ? ` on ${what}` : ''}`)}">
                </div>
                <section>
                    <h2>Steam prices</h2>
                    <table>
                        <thead><tr>${s.worn ? '<th scope="col">Condition</th>' : ''}<th scope="col">Price</th><th scope="col">Seller keeps</th>${boosts ? '<th scope="col">With Stat Boost</th>' : ''}</tr></thead>
                        <tbody>
${s.rows.map(r => `                            <tr>${s.worn ? `<th scope="row">${r.name}</th>` : ''}<td>${cell(r.plain)}</td><td>${r.plain?.cents > 0 ? usd(kept(r.plain.cents)) : '–'}</td>${boosts ? `<td>${r.boost?.cents > 0 ? usd(r.boost.cents) : '–'}</td>` : ''}</tr>`).join('\n')}
                        </tbody>
                    </table>
                    <p class="form-help">Lowest price on the Steam Community Market${s.checked ? `, checked on ${day(s.checked)}` : ''}.${floor}</p>
                </section>
            </div>

            <section class="section" id="trades">
                <h2>Up for trade on PD2Hub</h2>
                <p class="lead">Here, players swap skins for other skins or for metal from Team Fortress 2, never for money.</p>
                <p class="listings-status" id="tradesStatus" role="status">Looking for listings…</p>
                <ul class="places" id="tradesList" hidden></ul>
                <div class="skin-links"><a class="btn btn-quiet" href="market.html?search=${encodeURIComponent(s.name)}">See it on the market</a> <a class="btn btn-quiet" href="market.html#sell">List yours</a> <a class="btn btn-quiet" href="wanted.html?skin=${encodeURIComponent(s.name)}">I’m looking for it</a></div>
            </section>

            <section class="section">
                <h2>${others.length >= 3 && s.weapon ? 'More for this weapon' : 'Other skins'}</h2>
                <div class="skin-tiles">
                    ${near.slice(0, 6).map(tile).join('\n                    ')}
                </div>
            </section>
        </div>`
    });
}

function overview() {
    const kinds = [['Rifles', /(?<!SNIPER )RIFLE$/], ['Submachine guns', /SUBMACHINE GUN$/], ['Shotguns', /SHOTGUN$/], ['Pistols and revolvers', /(PISTOL|REVOLVER)$/],
        ['Light machine guns', /LIGHT MACHINE GUN$/], ['Sniper rifles', /SNIPER RIFLE$/], ['Other weapons', /./], ['Armor and more', /^/]];
    const sorted = [...skins].sort((a, b) => a.weapon.localeCompare(b.weapon) || a.title.localeCompare(b.title));
    const kindOf = s => kinds.find(([, pattern]) => pattern.test(s.weapon))[0];
    const groups = kinds.map(([kind]) => [kind, sorted.filter(s => kindOf(s) === kind)]).filter(([, list]) => list.length > 0);
    const newest = skins.map(s => s.checked).filter(Boolean).sort().at(-1);
    return page({
        path: 'skins.html',
        title: 'PAYDAY 2 Skin Prices | PD2Hub',
        description: `What ${skins.length} PAYDAY 2 skins cost on Steam in every condition, and which of them players trade right now.`,
        image: `${SITE}/og-banner.png`,
        data: crumbs([['Market', 'market.html'], ['Skin prices']]),
        body: `        <div class="room-head at-market">
            <div class="wrap page-head">
                <div>
                    <p class="crumb"><a href="market.html">Market</a></p>
                    <h1>Skin prices</h1>
                    <p>What PAYDAY 2 skins cost on Steam. Pick one to see every condition, and who trades it here.</p>
                </div>
            </div>
            <div class="wall"><span class="door door-bottom"></span></div>
        </div>

        <div class="wrap page-end">
            <p class="form-help skin-note">These are the ${skins.length} skins that have been on PD2Hub so far. New ones are added every week.${newest ? ` Prices were last checked on ${day(newest)}.` : ''}</p>
${groups.map(([kind, list]) => `            <section class="skin-group">
                <h2>${kind}</h2>
                <div class="skin-tiles">
                    ${list.map(tile).join('\n                    ')}
                </div>
            </section>`).join('\n')}
        </div>`
    });
}

mkdirSync(new URL('skins/', root), { recursive: true });
const made = new Set(['list.js']);
for (const s of skins) {
    made.add(`${s.slug}.html`);
    write(`skins/${s.slug}.html`, skinPage(s));
}
for (const file of readdirSync(new URL('skins/', root))) if (!made.has(file)) rmSync(new URL(`skins/${file}`, root));
write('skins.html', overview());
write('skins/list.js', `// Made by .github/skins/build.mjs: the skins that have a page of their own, by their full name\nconst SKIN_PAGES = ${JSON.stringify(Object.fromEntries(skins.map(s => [s.name, s.slug])), null, 1)};\n`);
const others = read('sitemap.xml').split('\n').filter(line => !/\/skins(\.html|\/)/.test(line));
const at = others.findIndex(line => line.includes('</urlset>'));
others.splice(at, 0, ...['skins.html', ...skins.map(s => `skins/${s.slug}.html`)].map(path => `  <url><loc>${SITE}/${path}</loc></url>`));
write('sitemap.xml', others.join('\n'));
console.log(`${skins.length} skin pages`);
