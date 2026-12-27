// --- "LIST SKINS" TAB (market page) ---
// The seller picks one or more skins from their Steam inventory and sets one price for all.
// Uses getSavedUser, apiRequest, prefillTradeLink, tradeLinkProblem, metalText, metalValueText, showToast and
// the skeleton tiles from main.js, and el, formatPrice, refinedCents, centsInMetal,
// announceListingsChange and loadListings from market.js, which also calls initSellTab,
// openSellTab and updatePriceFields.

const PRICE_POLL_MS = 6000;
const MAX_COPIES = 999;          // in one listing; matches the server

let ownSkins = [];               // skins with copies that are not listed yet
let inventoryLoaded = false;
let inventoryRequest = 0;        // only the newest answer counts; hiding the skins cancels it
const picked = new Map();        // full Steam name -> { skin, row, details, qty }
const steamPrices = new Map();   // full Steam name -> cents, or null if Steam has no price
let listingsRoom = Infinity;     // how many more listings the seller can have
let cheapCents = 3;              // the server's limit for "Select all worth $0.03 or less"
let priceTimer = null;
let priceRequest = 0;            // only the newest answer counts
let listingBusy = false;

const byId = id => document.getElementById(id);
const publicHint = [...byId('importHint').childNodes].map(node => node.cloneNode(true)); // "must be set to public", with its link
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const skinCount = n => plural(n, 'skin', 'skins');
const copyCount = n => plural(n, 'copy', 'copies');
const copiesLeft = skin => Math.min(skin.available ?? skin.count, MAX_COPIES);

function steamPriceText(skin) {
    const cents = steamPrices.get(skin.marketName);
    if (cents === undefined) return 'checking the Steam price…';
    return cents > 0 ? `${formatPrice(cents)} on Steam` : 'Steam price not found';
}

function skinRow(skin, details) {
    const row = el('div', 'prize-row');
    if (/^#[0-9a-f]{6}$/i.test(skin.color || '')) row.style.setProperty('--rarity-color', skin.color);
    const img = skinImage(skin.image, skin.imageLarge);
    if (img) row.append(img);
    const text = el('div', 'skin-text');
    text.append(el('div', 'inv-name', skin.name), el('div', 'inv-meta', details));
    row.append(text);
    return row;
}

// --- THE SELLER'S SKINS ---
// Closed, a button invites the seller to show their skins; open, a switch can hide them again
function showStash(open) {
    byId('stashClosed').hidden = open;
    byId('stashSwitch').hidden = !open;
}

async function importInventory() {
    const hint = byId('importHint');
    const grid = byId('inventoryGrid');
    const request = ++inventoryRequest;
    hint.textContent = 'Loading your Steam inventory…';
    const slow = setTimeout(() => {
        if (request === inventoryRequest) hint.textContent = 'Still loading your Steam inventory. If the server was asleep, this can take up to a minute.';
    }, SERVER_SLOW_MS);
    showStash(true);
    showSkeletonTiles(grid);
    try {
        const { items } = await apiRequest('/api/inventory');
        if (request !== inventoryRequest) return;
        inventoryLoaded = true;
        ownSkins = items;
        keepValidPicks();
        byId('invFilter').style.display = items.length > 8 ? 'block' : 'none';
        drawTiles();
        hint.textContent = items.length === 0
            ? 'No unlisted, tradable PAYDAY 2 items found in your inventory.'
            : `${plural(items.length, 'item', 'items')}. Name, condition and rarity are locked to Steam’s data.`;
        if (items.length > 0) loadSteamPrices();
    } catch (err) {
        if (request !== inventoryRequest) return;
        // The server says what went wrong: a private inventory, or Steam being busy
        hint.textContent = `${err.message} To try again, switch “Show my skins” off and on.`;
        if (/set to public/.test(err.message)) {
            const settings = el('a', null, 'Open your Steam privacy settings');
            settings.href = 'https://steamcommunity.com/my/edit/settings';
            settings.target = '_blank';
            settings.rel = 'noopener noreferrer';
            hint.append(' ', settings);
        }
        showToast(err.message);
    } finally {
        clearTimeout(slow);
        if (request === inventoryRequest) clearSkeletonTiles(grid);
    }
}

// The skins that match the filter box
function shownSkins() {
    const term = byId('invFilter').value.trim().toLowerCase();
    return term ? ownSkins.filter(skin => skin.name.toLowerCase().includes(term)) : ownSkins;
}

function drawTiles() {
    const grid = byId('inventoryGrid');
    grid.replaceChildren(...shownSkins().map(skin => {
        const tile = el('div', 'inv-tile');
        tile.setAttribute('role', 'option');
        tile.dataset.skin = skin.marketName;
        tile.tabIndex = -1;
        if (/^#[0-9a-f]{6}$/i.test(skin.color || '')) tile.style.setProperty('--rarity-color', skin.color);
        const picture = el('div', 'tile-picture');
        const img = skinImage(skin.image, skin.imageLarge);
        if (img) picture.append(img);
        const left = skin.available ?? skin.count;
        if (left > 1) picture.append(el('span', 'tile-count', `×${left}`));
        picture.append(el('span', 'tile-price'));
        // "WEAPON | Skin": the skin's own name is what tells them apart
        const [weapon, ...rest] = skin.name.split(' | ');
        const meta = [skin.condition, skin.statBoost ? 'Stat Boost' : null,
            left < skin.count ? `${left} of ${skin.count} left` : null].filter(Boolean);
        tile.append(picture, el('div', 'inv-name', rest.join(' | ') || weapon),
            el('div', 'inv-meta', rest.length ? weapon : ''), el('div', 'inv-meta', meta.join(' · ')));

        const toggle = () => {
            if (listingBusy) return;
            if (picked.has(skin.marketName)) unpickSkin(skin.marketName); else pickSkin(skin, 1);
            renderPicks();
        };
        tile.addEventListener('click', toggle);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        return tile;
    }));
    if (grid.firstElementChild) grid.firstElementChild.tabIndex = 0;
    grid.style.display = 'grid';
    renderPicks();
}

// Tab goes to one skin and then on to the price; the arrow keys move between the skins
function moveInStash(event) {
    const tiles = [...byId('inventoryGrid').querySelectorAll('[data-skin]')];
    const at = tiles.indexOf(document.activeElement);
    if (at < 0) return;
    const columns = tiles.filter(tile => tile.offsetTop === tiles[0].offsetTop).length;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + columns, ArrowUp: at - columns, Home: 0, End: tiles.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    tiles[to]?.focus();
}

// The toggle decides whether the user's skins are loaded and shown at all.
// The choice is remembered on this device.
function onSkinsToggle() {
    const on = byId('showSkinsToggle').checked;
    try { localStorage.setItem('pd2_show_skins', on ? '1' : '0'); } catch {}
    if (on) {
        importInventory();
        return;
    }
    clearTimeout(priceTimer);
    priceRequest++;
    inventoryRequest++;
    inventoryLoaded = false;
    ownSkins = [];
    for (const name of [...picked.keys()]) unpickSkin(name);
    byId('inventoryGrid').replaceChildren();
    byId('inventoryGrid').style.display = 'none';
    byId('invFilter').style.display = 'none';
    byId('priceStatus').textContent = '';
    byId('importHint').replaceChildren(...publicHint.map(node => node.cloneNode(true)));
    showStash(false);
    renderPicks();
}

// --- STEAM PRICES ---
// Steam only answers a few price lookups per minute, so the server looks them up slowly and
// this page asks again until every skin has an answer. Listing never has to wait for it.
async function loadSteamPrices(retry = false) {
    clearTimeout(priceTimer);
    const request = ++priceRequest;
    let pending = 1;
    try {
        const plan = await apiRequest(`/api/listings/bulk${retry ? '?retry=1' : ''}`);
        if (request !== priceRequest) return;
        for (const skin of [...plan.ready, ...plan.skipped, ...plan.unknown]) {
            if (skin.pending) steamPrices.delete(skin.marketName);
            else steamPrices.set(skin.marketName, skin.steamPriceCents);
        }
        listingsRoom = plan.room;
        cheapCents = plan.maxSteamCents;
        pending = plan.unknown.filter(skin => skin.pending).length;
        byId('priceStatus').textContent = pending === 0 ? ''
            : plan.steamPaused
                ? `Steam is refusing price lookups for the moment. The site keeps trying; ${pending} left to check.`
                : `Checking Steam prices: ${pending} left, about one every 3 seconds. You don’t have to wait for it.`;
        byId('retryPricesBtn').hidden = !plan.unknown.some(skin => !skin.pending);
        renderPicks();
    } catch {
        // Not worth a message: the next try follows shortly
        if (request !== priceRequest) return;
    }
    if (pending > 0) scheduleSteamPrices();
}

function scheduleSteamPrices() {
    clearTimeout(priceTimer);
    priceTimer = setTimeout(() => {
        if (document.hidden || byId('sellpanel').hidden) scheduleSteamPrices();
        else loadSteamPrices();
    }, PRICE_POLL_MS);
}

// --- PICKED SKINS ---
// Each picked skin keeps its row, so typing in one is never interrupted by a redraw
function pickSkin(skin, copies) {
    if (picked.has(skin.marketName)) return;
    const row = skinRow(skin, '');
    const pick = { skin, row, details: row.querySelector('.inv-meta'), qty: null };
    if (copiesLeft(skin) > 1) {
        const stepper = el('div', 'stepper');
        pick.qty = el('input');
        pick.qty.type = 'number';
        pick.qty.min = 1;
        pick.qty.max = copiesLeft(skin);
        pick.qty.step = 1;
        pick.qty.required = true;
        pick.qty.value = Math.min(copies, copiesLeft(skin));
        pick.qty.setAttribute('aria-label', `Copies of ${skin.name}`);
        pick.qty.addEventListener('input', renderPicks);
        const step = (sign, by, name) => {
            const btn = el('button', null, sign);
            btn.type = 'button';
            btn.setAttribute('aria-label', `${name} ${skin.name}`);
            btn.addEventListener('click', () => {
                pick.qty.value = Math.min(Math.max((Number(pick.qty.value) || 0) + by, 1), copiesLeft(skin));
                renderPicks();
            });
            return btn;
        };
        stepper.append(step('−', -1, 'One copy less of'), pick.qty, step('+', 1, 'One more copy of'));
        row.append(stepper);
    }
    const removeBtn = el('button', 'btn-drop', '×');
    removeBtn.type = 'button';
    removeBtn.setAttribute('aria-label', `Remove ${skin.name}`);
    removeBtn.addEventListener('click', () => {
        const next = row.nextElementSibling || row.previousElementSibling;
        unpickSkin(skin.marketName);
        renderPicks();
        (next?.querySelector('.btn-drop') || byId('showSkinsToggle')).focus({ preventScroll: true });
    });
    row.append(removeBtn);
    picked.set(skin.marketName, pick);
    byId('pickedRows').append(row);
}

function unpickSkin(name) {
    picked.get(name)?.row.remove();
    picked.delete(name);
}

const pickedCopies = pick => pick.qty ? Math.max(Number(pick.qty.value) || 0, 0) : 1;

// After the inventory was read again: drop what is gone, and never offer more copies than are left
function keepValidPicks() {
    const now = new Map(ownSkins.map(skin => [skin.marketName, skin]));
    const before = [...picked.values()].map(pick => [pick.skin.marketName, pickedCopies(pick)]);
    for (const [name, copies] of before) {
        unpickSkin(name);
        if (now.has(name)) pickSkin(now.get(name), copies || 1);
    }
}

// What the seller asks for, in cents, as far as it is known
function askedCents() {
    if (!paysInMetal()) return Math.max(Math.round(Number(byId('itemPrice').value) * 100), 0) || null;
    return refinedCents ? askedScrap() * refinedCents / 9 : null;
}

function renderPicks() {
    const picks = [...picked.values()];
    const copies = picks.reduce((sum, pick) => sum + pickedCopies(pick), 0);
    const shown = shownSkins();
    const cheap = shown.filter(isCheap);

    byId('pickActions').hidden = ownSkins.length === 0;
    byId('pickAllBtn').textContent = `Select all (${shown.length})`;
    byId('pickCheapBtn').textContent = `Select all worth ${formatPrice(cheapCents)} or less (${cheap.length})`;
    byId('pickCheapBtn').hidden = cheap.length === 0;
    byId('pickNoneBtn').hidden = picks.length === 0;

    for (const tile of byId('inventoryGrid').querySelectorAll('[data-skin]')) {
        const on = picked.has(tile.dataset.skin);
        tile.classList.toggle('selected', on);
        tile.setAttribute('aria-selected', String(on));
        const cents = steamPrices.get(tile.dataset.skin);
        tile.querySelector('.tile-price').textContent = cents > 0 ? formatPrice(cents) : '';
        tile.querySelector('.tile-price').title = 'Steam price';
    }
    for (const { skin, details } of picks) {
        details.textContent = [skin.condition, skin.statBoost ? 'Stat Boost' : null,
            copiesLeft(skin) > 1 ? `${copiesLeft(skin)} left` : null, steamPriceText(skin)].filter(Boolean).join(' · ');
    }

    byId('pickedBox').hidden = picks.length === 0;
    byId('pickedEmpty').hidden = picks.length > 0;
    byId('pickedTitle').textContent = picks.length === 0 ? 'Nothing selected yet' : `${skinCount(picks.length)}, ${copyCount(copies)}`;
    byId('askTotal').textContent = askTotalText(copies);
    byId('copyActions').hidden = !picks.some(pick => pick.qty);
    byId('listBtn').textContent = listingBusy ? 'Listing…' : picks.length === 0 ? 'List skins' : `List ${skinCount(picks.length)} (${copyCount(copies)})`;

    // Only speaks up when something needs attention
    const notices = [];
    const asked = askedCents();
    const dear = asked === null ? [] : picks.filter(({ skin }) => {
        const cents = steamPrices.get(skin.marketName);
        return cents > cheapCents && cents > asked * 2;
    });
    if (dear.length > 0) {
        const names = dear.slice(0, 3).map(pick => pick.skin.name).join(', ');
        notices.push(`Check your price: on Steam, ${names}${dear.length > 3 ? ` and ${dear.length - 3} more` : ''} `
            + `${dear.length === 1 ? 'is' : 'are'} worth more than twice what you ask.`);
    }
    if (picks.length > listingsRoom) {
        notices.push(`You have room for ${plural(listingsRoom, 'more listing', 'more listings')}, so ${skinCount(picks.length - listingsRoom)} won’t fit.`);
    }
    byId('pickNotice').textContent = notices.join(' ');
    byId('pickNotice').hidden = notices.length === 0;
}

function isCheap(skin) {
    const cents = steamPrices.get(skin.marketName);
    return cents > 0 && cents <= cheapCents;
}

// The "Select all" buttons take every copy; skins that were already picked keep their number
function pickMany(skins) {
    for (const skin of skins) pickSkin(skin, copiesLeft(skin));
    renderPicks();
}

function setAllCopies(copiesOf) {
    for (const { skin, qty } of picked.values()) if (qty) qty.value = copiesOf(skin);
    renderPicks();
}

// --- ASKING PRICE: SKINS OR TF2 METAL ---
const METAL_FIELDS = ['itemRefined', 'itemReclaimed', 'itemScrap'];
const paysInMetal = () => byId('payMetal').checked;

function askedScrap() {
    const [refined, reclaimed, scrap] = METAL_FIELDS.map(id => Number(byId(id).value) || 0);
    return refined * 9 + reclaimed * 3 + scrap;
}

function updatePriceFields() {
    const metal = paysInMetal();
    byId('itemPriceGroup').hidden = metal;
    byId('itemMetal').hidden = !metal;
    // The browser skips disabled fields when it checks the form
    byId('itemPrice').disabled = metal;
    for (const id of METAL_FIELDS) byId(id).disabled = !metal;

    const scrap = askedScrap();
    const problem = scrap < 1 ? 'Enter at least 1 scrap.' : scrap > 9000 ? 'The highest metal price is 1,000 refined.' : '';
    byId('itemScrap').setCustomValidity(problem);
    // The dollar sign stays next to the number
    byId('itemPrice').style.width = `${Math.max(byId('itemPrice').value.length, 4)}ch`;
    renderPicks();
}

// What the price comes to, below the price boxes
function askTotalText(copies) {
    if (!paysInMetal()) {
        const cents = askedCents();
        if (!cents) return '';
        const inMetal = refinedCents ? `Each copy: about ${centsInMetal(cents)} in TF2 metal.` : '';
        return copies > 1 ? `${inMetal} ${copyCount(copies)} together: ${formatPrice(cents * copies)}.`.trim() : inMetal;
    }
    const scrap = askedScrap();
    if (byId('itemScrap').validationMessage && (scrap < 1 || scrap > 9000)) return byId('itemScrap').validationMessage;
    if (!Number.isInteger(scrap)) return 'Use whole numbers.';
    const worth = n => (refinedCents ? `, ${metalValueText(n * refinedCents / 9)}` : '');
    return copies > 1
        ? `Each copy: ${metalText(scrap)}${worth(scrap)}. ${copyCount(copies)} together: ${metalText(scrap * copies)}${worth(scrap * copies)}.`
        : `Each copy: ${metalText(scrap)}${worth(scrap)}.`;
}

function updateNoteCounter() {
    byId('noteCounter').textContent = `${byId('itemNote').value.length}/140`;
}

// --- TRADE URL ON OLDER LISTINGS ---
// Steam keeps one trade URL per account active. If older listings have another one than the
// form, a button puts the new one on them without having to list anything.
async function checkOldLinks() {
    const button = byId('relinkBtn');
    const link = byId('sellerTradeLink').value.trim();
    const user = getSavedUser();
    button.hidden = true;
    const usable = !!user && !tradeLinkProblem(link, user.steamId);
    byId('linkState').textContent = usable ? 'ready' : 'needed';
    byId('linkState').className = usable ? 'good' : 'needed';
    if (!usable) {
        byId('linkBox').open = true;
        return;
    }
    const mine = await apiRequest('/api/listings/mine').catch(() => []);
    if (byId('sellerTradeLink').value.trim() !== link) return;
    const old = mine.filter(listing => listing.tradeLink !== link).length;
    button.textContent = `Use this trade URL on my ${plural(old, 'older listing', 'older listings')} too`;
    button.hidden = old === 0;
    if (old > 0) byId('linkBox').open = true;
}

async function updateOldLinks() {
    const button = byId('relinkBtn');
    const giveBack = holdFocus(button);
    button.disabled = true;
    try {
        const data = await apiRequest('/api/me/trade-link', {
            method: 'POST',
            body: JSON.stringify({ tradeLink: byId('sellerTradeLink').value.trim(), updateListings: true })
        });
        showToast(data.message);
        announceListingsChange();
        loadListings();
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
        giveBack(button);
    }
}

// --- LISTING ---
async function handleListingSubmit(event) {
    event.preventDefault();
    if (listingBusy) return;
    if (picked.size === 0) {
        showToast('Pick at least one skin first.');
        return;
    }
    const linkInput = byId('sellerTradeLink');
    const problem = tradeLinkProblem(linkInput.value.trim(), getSavedUser()?.steamId ?? 0);
    if (problem) {
        showToast(problem);
        byId('linkBox').open = true;
        linkInput.focus();
        return;
    }

    listingBusy = true;
    byId('listBtn').textContent = 'Listing…';
    const slow = setTimeout(showToast, SERVER_SLOW_MS, SERVER_WAKING);
    const giveBack = holdFocus(byId('listingForm'));
    byId('listBtn').disabled = true;
    byId('listResult').hidden = true;
    try {
        const data = await apiRequest('/api/listings/bulk', {
            method: 'POST',
            body: JSON.stringify({
                items: [...picked].map(([marketName, pick]) => ({ marketName, quantity: pickedCopies(pick) })),
                ...(paysInMetal() ? { priceScrap: askedScrap() } : { price: byId('itemPrice').value }),
                note: byId('itemNote').value,
                tradeLink: linkInput.value.trim()
            })
        });
        // What could not be listed stays selected, with the reason below the form
        for (const skin of data.listed) unpickSkin(skin.marketName);
        if (data.failed.length === 0) {
            for (const id of ['itemPrice', ...METAL_FIELDS, 'itemNote']) byId(id).value = '';
            updateNoteCounter();
        }
        updatePriceFields();
        showResult(data);
        announceListingsChange();
        loadListings();
    } catch (err) {
        showToast(err.message);
    } finally {
        clearTimeout(slow);
        listingBusy = false;
        byId('listBtn').disabled = false;
        renderPicks(); // puts the button's text back
        giveBack(byId('listBtn'));
    }
}

function showResult({ message, failed }) {
    byId('listResultTitle').textContent = message;
    byId('listResultHelp').hidden = failed.length === 0;
    byId('listResultHelp').textContent = `${skinCount(failed.length)} could not be listed:`;
    byId('listResultRows').replaceChildren(...failed.map(skin => skinRow(skin, skin.reason)));
    byId('listResult').hidden = false;
    byId('listResultTitle').focus();
}

// --- START ---
// The page calls this once, before it opens a tab
function initSellTab() {
    const toggle = byId('showSkinsToggle');
    try { toggle.checked = localStorage.getItem('pd2_show_skins') === '1' && !!getSavedUser(); } catch {}
    toggle.addEventListener('change', onSkinsToggle);
    byId('openStashBtn').addEventListener('click', () => {
        toggle.checked = true;
        onSkinsToggle();
        toggle.focus();
    });
    byId('seeListingsBtn').addEventListener('click', () => byId('tab-mine').click());
    byId('invFilter').addEventListener('input', drawTiles);
    byId('inventoryGrid').addEventListener('keydown', moveInStash);
    byId('inventoryGrid').addEventListener('focusin', event => {
        const focused = event.target.closest('[data-skin]');
        if (!focused) return;
        for (const tile of byId('inventoryGrid').querySelectorAll('[tabindex="0"]')) tile.tabIndex = -1;
        focused.tabIndex = 0;
    });
    byId('invFilter').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); }); // would submit the form
    byId('pickAllBtn').addEventListener('click', () => pickMany(shownSkins()));
    byId('pickCheapBtn').addEventListener('click', () => pickMany(shownSkins().filter(isCheap)));
    byId('pickNoneBtn').addEventListener('click', () => {
        for (const name of [...picked.keys()]) unpickSkin(name);
        renderPicks();
        byId('pickAllBtn').focus();
    });
    byId('retryPricesBtn').addEventListener('click', () => loadSteamPrices(true));
    byId('everyCopyBtn').addEventListener('click', () => setAllCopies(copiesLeft));
    byId('oneCopyBtn').addEventListener('click', () => setAllCopies(() => 1));

    for (const id of ['paySkins', 'payMetal', 'itemPrice', ...METAL_FIELDS]) byId(id).addEventListener('input', updatePriceFields);
    byId('itemNote').addEventListener('input', updateNoteCounter);
    byId('sellerTradeLink').addEventListener('input', checkOldLinks);
    byId('relinkBtn').addEventListener('click', updateOldLinks);
    byId('listingForm').addEventListener('submit', handleListingSubmit);

    // Something was listed, sold or removed: the copies left and the old links may differ now
    document.addEventListener('mylistingschange', () => {
        inventoryLoaded = false;
        if (!byId('sellpanel').hidden) openSellTab();
    });

    updatePriceFields();
}

function openSellTab() {
    if (!getSavedUser()) return;
    if (byId('showSkinsToggle').checked && !inventoryLoaded) importInventory();
    prefillTradeLink().then(checkOldLinks);
}
