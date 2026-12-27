// --- PUT AN OFFER TOGETHER (offer.html?listing=<id>) ---
// The buyer picks their own skins until their Steam prices match what the seller asks for. The page only
// does the sums: the offer itself is made on Steam, and nothing is saved or sent anywhere.
// Uses watchInventory, skinTile, make, nameParts and showInventoryProblem from inventory.js, and
// apiRequest, keepTrying, failText, holdFocus, metalText and showToast from main.js.

const OFFER_LISTING_KEY = 'pd2_offer_listing'; // the listing, while the visitor signs in on Steam
const TILES_SHOWN = 60;
const offerPart = id => document.getElementById(id);
const money = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: cents > 0 && cents < 10 && !Number.isInteger(cents) ? 3 : 2 });

let listing = null;
let mySkins = [];
const chosen = new Map(); // full Steam name -> copies

const wantedCopies = () => Math.min(Math.max(Math.floor(Number(offerPart('offerCopies').value)) || 1, 1), listing.quantity);
const askedFor = () => listing.priceCents * wantedCopies();
const usable = () => mySkins.filter(skin => skin.steamPriceCents > 0).sort((a, b) => b.steamPriceCents - a.steamPriceCents);
const offered = () => mySkins.reduce((total, skin) => total + (skin.steamPriceCents || 0) * (chosen.get(skin.marketName) || 0), 0);

// The listing as a line of text: what the seller wants for this many copies
function askedText() {
    const n = wantedCopies();
    return listing.priceScrap > 0 ? `${metalText(listing.priceScrap * n)}, about ${money(askedFor())}` : `skins worth ${money(askedFor())}`;
}

function showListing() {
    const { title, weapon } = nameParts(listing.itemName);
    offerPart('offerTitle').textContent = title;
    offerPart('offerWeapon').textContent = [weapon, listing.condition, listing.statBoost ? 'Stat Boost' : null].filter(Boolean).join(', ');
    offerPart('offerSeller').textContent = `Listed by ${listing.sellerName}`;
    const picture = skinImage(listing.imageUrl, listing.imageLargeUrl);
    if (/^#[0-9a-f]{6}$/i.test(listing.rarityColor || '')) offerPart('offerLamp').style.setProperty('--rarity-color', listing.rarityColor);
    offerPart('offerLamp').replaceChildren(...(picture ? [picture] : []));
    offerPart('offerCopiesBox').hidden = listing.quantity < 2;
    offerPart('offerCopies').max = listing.quantity;
    offerPart('offerCopiesOf').textContent = `of ${listing.quantity}`;
    offerPart('offerNote').hidden = !listing.note;
    offerPart('offerNote').textContent = listing.note || '';
    // Metal is what this seller wants, so skins are only a suggestion
    offerPart('offerMetal').hidden = !(listing.priceScrap > 0);
    offerPart('offerSteam').href = listing.tradeLink?.startsWith('https://steamcommunity.com/tradeoffer/new/') ? listing.tradeLink : '#';
}

function change(skin, by) {
    const next = Math.min(Math.max((chosen.get(skin.marketName) || 0) + by, 0), skin.count);
    if (next === 0) chosen.delete(skin.marketName);
    else chosen.set(skin.marketName, next);
    showOffer();
}

// Skins that add up to the price with as little as possible on top. Every skin gets a try as the first
// pick; then come the dearest ones that still fit, and the cheapest one that closes the gap. The best
// try wins, and with the same total the one with fewer copies.
function mixFrom(skins, first, asked) {
    const take = new Map();
    const free = skin => skin.count - (take.get(skin) || 0);
    let total = 0;
    const add = (skin, copies) => { take.set(skin, (take.get(skin) || 0) + copies); total += copies * skin.steamPriceCents; };
    add(first, 1);
    for (const skin of skins) {
        const copies = Math.min(Math.floor((asked - total) / skin.steamPriceCents), free(skin));
        if (copies > 0) add(skin, copies);
    }
    while (total < asked) {
        const last = skins.findLast(skin => free(skin) > 0 && total + skin.steamPriceCents >= asked) || skins.find(skin => free(skin) > 0);
        if (!last) break; // all of them together are not enough
        add(last, 1);
    }
    // Closing the gap can make some of the others unnecessary, the cheapest ones first
    for (const skin of [...skins].reverse()) while (take.get(skin) > 0 && total - skin.steamPriceCents >= asked) add(skin, -1);
    return { take, total, copies: [...take.values()].reduce((sum, n) => sum + n, 0) };
}

function suggest() {
    const skins = usable();
    const asked = askedFor();
    let best = null;
    for (const first of skins) {
        const mix = mixFrom(skins, first, asked);
        const better = !best || (best.total < asked ? mix.total > best.total : mix.total >= asked && (mix.total < best.total || (mix.total === best.total && mix.copies < best.copies)));
        if (better) best = mix;
    }
    chosen.clear();
    for (const [skin, copies] of best?.take || []) if (copies > 0) chosen.set(skin.marketName, copies);
    showOffer();
}

const offerLines = () => mySkins.filter(skin => chosen.has(skin.marketName)).map(skin => `${chosen.get(skin.marketName)}× ${skin.marketName}`);

function showOffer() {
    const asked = askedFor();
    const have = offered();
    const enough = have >= asked && chosen.size > 0;
    offerPart('offerAsked').textContent = askedText();
    offerPart('offerHave').textContent = money(have);
    offerPart('offerBar').style.width = `${Math.min(have / asked, 1) * 100}%`;
    offerPart('offerMeter').classList.toggle('enough', enough);
    offerPart('offerSays').textContent = chosen.size === 0 ? 'Pick some of your skins, or let the site suggest a mix.'
        : !enough ? `${money(asked - have)} to go.`
        : have > asked * 1.25 && have - asked > 5 ? `Enough, and ${money(have - asked)} more than the seller asks. You could take something out.`
        : 'That matches the price. The seller decides whether to accept it.';
    offerPart('offerPicked').replaceChildren(...mySkins.filter(skin => chosen.has(skin.marketName)).map(skin => {
        const row = make('li', null, `${chosen.get(skin.marketName)}× ${skin.name}${skin.condition ? `, ${skin.condition}` : ''}${skin.statBoost ? ', Stat Boost' : ''}`);
        row.append(make('span', 'muted', ` ${money(skin.steamPriceCents * chosen.get(skin.marketName))}`));
        return row;
    }));
    offerPart('offerNext').hidden = chosen.size === 0;
    offerPart('offerClear').hidden = chosen.size === 0;
    for (const tile of offerPart('offerTiles').children) {
        const n = chosen.get(tile.dataset.skin) || 0;
        tile.classList.toggle('chosen', n > 0);
        tile.querySelector('output').textContent = n;
        tile.querySelector('.less').disabled = n === 0;
        tile.querySelector('.more').disabled = n >= Number(tile.dataset.count);
    }
}

function drawTiles() {
    const term = offerPart('offerFilter').value.trim().toLowerCase();
    const skins = usable().filter(skin => skin.marketName.toLowerCase().includes(term));
    offerPart('offerFilter').hidden = usable().length <= 8;
    offerPart('offerMore').hidden = skins.length <= TILES_SHOWN;
    offerPart('offerMore').textContent = `The ${TILES_SHOWN} dearest are shown. Use the search box for the other ${skins.length - TILES_SHOWN}.`;
    const held = document.activeElement?.closest?.('.offer-tile');
    const heldClass = document.activeElement?.className;
    offerPart('offerTiles').replaceChildren(...skins.slice(0, TILES_SHOWN).map(skin => {
        const tile = skinTile(skin, [`${money(skin.steamPriceCents)}${skin.count > 1 ? ` each, you have ${skin.count}` : ''}`]);
        tile.classList.add('offer-tile');
        tile.dataset.skin = skin.marketName;
        tile.dataset.count = skin.count;
        const stepper = make('div', 'stepper');
        const button = (className, sign, by, label) => {
            const node = make('button', className, sign);
            node.type = 'button';
            node.setAttribute('aria-label', `${label} ${skin.name}`);
            node.addEventListener('click', () => {
                const giveBack = holdFocus(stepper);
                change(skin, by);
                giveBack(stepper.querySelector(by > 0 ? '.less' : '.more')); // the pressed one may have switched off
            });
            return node;
        };
        const count = make('output', null, '0');
        count.setAttribute('aria-label', `Copies of ${skin.name} in your offer`);
        stepper.append(button('less', '−', -1, 'One less of'), count, button('more', '+', 1, 'One more of'));
        tile.append(stepper);
        return tile;
    }));
    // New prices draw the tiles again while somebody may be using them
    if (held) [...offerPart('offerTiles').children].find(tile => tile.dataset.skin === held.dataset.skin)?.getElementsByClassName(heldClass)[0]?.focus({ preventScroll: true });
    showOffer();
}

async function copyOffer() {
    const text = `Hi! My offer for ${wantedCopies() > 1 ? `${wantedCopies()}× ` : ''}${listing.itemName}: ${offerLines().join(', ')}. Together ${money(offered())} at Steam prices. (Found on pd2hub.github.io)`;
    try {
        await navigator.clipboard.writeText(text);
        showToast('Copied. You can paste it into the message of the trade offer.');
    } catch {
        showToast('Your browser did not allow copying. The list stays on this page while you make the offer.');
    }
}

// An address with a listing, or the one from before the sign-in
function listingId() {
    const fromAddress = new URLSearchParams(window.location.search).get('listing');
    let saved = null;
    try {
        saved = sessionStorage.getItem(OFFER_LISTING_KEY);
        sessionStorage.removeItem(OFFER_LISTING_KEY);
    } catch {}
    const id = fromAddress || saved || '';
    if (!/^[0-9a-f]{24}$/i.test(id)) return null;
    if (!fromAddress) window.history.replaceState(null, '', `?listing=${id}`); // so that a reload works
    return id;
}

document.addEventListener('DOMContentLoaded', async () => {
    const status = offerPart('offerStatus');
    const id = listingId();
    if (!id) {
        status.textContent = 'Open a skin on the market first, and press “Pay with my skins” there.';
        offerPart('offerMissing').hidden = false;
        return;
    }
    // Signing in leads over Steam and back, without the part of the address that names the listing
    if (!getSavedUser()) try { sessionStorage.setItem(OFFER_LISTING_KEY, id); } catch {}
    const slow = setTimeout(() => { status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    listing = await keepTrying(() => apiRequest(`/api/listings/${id}`).finally(() => clearTimeout(slow)), (err, again) => {
        status.textContent = failText(err, again);
        offerPart('offerMissing').hidden = again;
    });
    if (!listing) return;
    showListing();
    offerPart('offerListing').hidden = false;
    status.textContent = '';

    const user = getSavedUser();
    if (!user) {
        offerPart('offerLogin').hidden = false;
        offerPart('offerAskedOut').textContent = `The seller asks for ${askedText()}${listing.quantity > 1 ? ' for each copy' : ''}.`;
        return;
    }
    if (user.steamId === listing.sellerSteamId) {
        status.textContent = 'This is your own listing.';
        offerPart('offerMissing').hidden = false;
        return;
    }
    offerPart('offerWork').hidden = false;
    offerPart('offerCopies').addEventListener('input', showOffer);
    offerPart('offerCopies').addEventListener('change', () => { offerPart('offerCopies').value = wantedCopies(); showOffer(); });
    offerPart('offerSuggest').addEventListener('click', suggest);
    offerPart('offerClear').addEventListener('click', () => { chosen.clear(); showOffer(); offerPart('offerSuggest').focus(); });
    offerPart('offerCopy').addEventListener('click', copyOffer);
    offerPart('offerFilter').addEventListener('input', drawTiles);
    showOffer();
    watchInventory({
        onSkins: data => {
            mySkins = data.items;
            offerPart('offerInventory').textContent = data.items.length === 0 ? 'There are no tradable PAYDAY 2 skins in your Steam inventory.'
                : checkText(data) ?? (usable().length === 0 ? 'Steam has no price for any of your skins right now, so there is nothing to compare with.' : '');
            offerPart('offerSuggest').disabled = usable().length === 0;
            drawTiles();
        },
        onStatus: text => { offerPart('offerInventory').textContent = text; },
        onProblem: text => showInventoryProblem(offerPart('offerInventory'), text)
    });
});
