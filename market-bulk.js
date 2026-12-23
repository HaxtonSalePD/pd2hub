// --- "LIST ALL MY SKINS" (market page, "List a skin" tab) ---
// Uses apiRequest, getSavedUser, tradeLinkProblem and showToast from main.js, and el, formatPrice,
// steamName, selectInvItem and the asking price functions from market.js.
//
// Steam only answers a few price lookups per minute, so the server looks them up slowly
// and this page asks again until every skin has an answer. The seller can confirm at any
// time; only the skins on screen at that moment are listed.

const BULK_POLL_MS = 6000;
const BULK_PRICE_FIELDS = ['bulkPay', 'bulkPrice', 'bulkRefined', 'bulkReclaimed', 'bulkScrap'];
let bulkPlan = null;            // the server's latest preview
let bulkOutdated = 0;           // own listings whose trade URL differs from the pasted one
let bulkRun = 0;                // goes up on every start or cancel, so late answers are ignored
let bulkTimer = null;
let bulkRequest = 0;            // only the newest preview counts; an older one may answer later
let bulkResultData = null;      // what the last bulk listing left on screen
let bulkBusy = false;
const bulkIncluded = new Set(); // skins without a Steam price that the seller ticked

const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const skinCount = n => plural(n, 'skin', 'skins');
const copyCount = n => plural(n, 'copy', 'copies');
const sumCopies = skins => skins.reduce((sum, s) => sum + (s.quantity ?? s.available), 0);

function skinRow(skin, details, control) {
    const row = el('div', 'prize-row');
    if (typeof skin.color === 'string' && /^#[0-9a-f]{6}$/i.test(skin.color)) row.style.setProperty('--rarity-color', skin.color);
    if (typeof skin.image === 'string' && skin.image.startsWith('https://community.cloudflare.steamstatic.com/economy/image/')) {
        const img = el('img');
        img.src = skin.image;
        img.alt = '';
        img.loading = 'lazy';
        row.append(img);
    }
    const text = el('div', 'skin-text');
    text.append(
        el('div', 'inv-name', skin.name),
        el('div', 'inv-meta', [skin.condition, skin.statBoost ? 'Stat Boost' : null,
            copyCount(skin.quantity ?? skin.available), details].filter(Boolean).join(' · '))
    );
    row.append(text);
    if (control) row.append(control);
    return row;
}

// One foldable list of skins. Groups remember whether they were open between redraws.
function skinGroup(id, title, help, rows, open = true) {
    const previous = document.getElementById(id);
    const group = el('details', 'skin-group');
    group.id = id;
    group.open = previous ? previous.open : open;
    group.append(el('summary', null, title));
    if (help) group.append(el('p', 'form-help', help));
    const list = el('div', 'skin-rows');
    list.append(...rows);
    group.append(list);
    return group;
}

// Opens the single-skin form with this skin already picked
function priceItMyself(skin) {
    const btn = el('button', 'btn-small-inline', 'Set a price');
    btn.type = 'button';
    btn.setAttribute('aria-label', `Set a price for ${skin.name}`);
    btn.addEventListener('click', () => {
        selectInvItem(skin, null);
        document.getElementById('selectedItemBox').scrollIntoView({ block: 'start' });
        focusPrice('item');
    });
    return btn;
}

function includeTick(skin) {
    const label = el('label', 'toggle-row');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = bulkIncluded.has(steamName(skin));
    box.dataset.skin = steamName(skin);
    box.setAttribute('aria-label', `List ${skin.name} anyway`);
    box.addEventListener('change', () => {
        if (box.checked) bulkIncluded.add(steamName(skin)); else bulkIncluded.delete(steamName(skin));
        renderBulkTotals();
    });
    label.append(box, el('span', null, 'List anyway'));
    return label;
}

function skippedGroup(id, skins) {
    return skinGroup(id, `${skinCount(skins.length)} worth more than $0.03: price these yourself`, null,
        skins.map(s => skinRow(s, `${formatPrice(s.steamPriceCents)} on Steam`, priceItMyself(s))));
}

// What the confirm button would list right now, within the listing limit
function bulkSelection() {
    const wanted = [...bulkPlan.ready, ...bulkPlan.unknown.filter(s => bulkIncluded.has(steamName(s)))];
    return { going: wanted.slice(0, bulkPlan.room), over: wanted.slice(bulkPlan.room) };
}

function renderBulkTotals() {
    const { going, over } = bulkSelection();
    const confirmBtn = document.getElementById('bulkConfirmBtn');
    const summary = document.getElementById('bulkSummary');

    summary.textContent = going.length > 0
        ? `${skinCount(going.length)} (${copyCount(sumCopies(going))}) will go up at ${askingPriceText('bulk')} each`
        : 'No skins to list right now';

    // Only speaks up when something needs attention. Steam keeps one trade URL per account
    // active, so a listing with a different one than the seller just pasted is out of date.
    const notices = [];
    if (bulkOutdated > 0) {
        notices.push(`The old trade URL on ${plural(bulkOutdated, 'listing', 'listings')} is no longer valid. It will be replaced with the one you entered.`);
    }
    if (over.length > 0) notices.push(`${skinCount(over.length)} won’t fit: the limit is ${bulkPlan.maxListings} listings at once.`);
    const notice = document.getElementById('bulkNotice');
    notice.textContent = notices.join(' ');
    notice.hidden = notices.length === 0;

    if (going.length > 0) {
        confirmBtn.textContent = `Yes, list ${skinCount(going.length)} (${copyCount(sumCopies(going))})`;
    } else {
        confirmBtn.textContent = `Only update the trade URL on ${plural(bulkOutdated, 'listing', 'listings')}`;
    }
    confirmBtn.hidden = going.length === 0 && bulkOutdated === 0;
}

function renderBulkReview() {
    const { ready, skipped, unknown, steamPaused } = bulkPlan;
    const pending = unknown.filter(s => s.pending).length;
    const lists = document.getElementById('bulkLists');
    const focused = document.activeElement?.dataset?.skin; // keep the keyboard position across redraws

    const groups = [];
    if (unknown.length > 0) {
        groups.push(skinGroup('bulkUnknown', `${skinCount(unknown.length)} with no Steam price yet`,
            'These are not listed unless you tick them. They could be worth more than $0.03.',
            unknown.map(s => skinRow(s, s.pending ? 'checking the Steam price…' : 'Steam price not found', includeTick(s)))));
    }
    if (skipped.length > 0) groups.push(skippedGroup('bulkSkipped', skipped));
    if (ready.length > 0) {
        groups.push(skinGroup('bulkReady', `${skinCount(ready.length)} worth $0.03 or less`, null,
            ready.map(s => skinRow(s, `${formatPrice(s.steamPriceCents)} on Steam`)), false));
    }
    const scroll = [...lists.querySelectorAll('.skin-group')].map(g => [g.id, g.querySelector('.skin-rows').scrollTop]);
    lists.replaceChildren(...groups);
    for (const [id, top] of scroll) {
        const list = document.getElementById(id)?.querySelector('.skin-rows');
        if (list) list.scrollTop = top;
    }
    if (focused) [...lists.querySelectorAll('[data-skin]')].find(b => b.dataset.skin === focused)?.focus({ preventScroll: true });

    document.getElementById('bulkStatus').textContent = pending === 0 ? ''
        : steamPaused
            ? `Steam is refusing price lookups for the moment. The site keeps trying; ${pending} left to check.`
            : `Checking Steam prices: ${pending} left. Steam allows about one every 3 seconds. You can wait, or list what is ready now.`;
    document.getElementById('bulkRetryBtn').hidden = !unknown.some(s => !s.pending);
    renderBulkTotals();
    document.getElementById('bulkReview').hidden = false;
}

// Without an answer there is just no notice; the server replaces old links either way
async function countOutdatedLinks() {
    const tradeLink = document.getElementById('bulkTradeLink').value.trim();
    const mine = await apiRequest('/api/listings/mine').catch(() => []);
    return mine.filter(listing => listing.tradeLink !== tradeLink).length;
}

// The seller listed, sold or removed something elsewhere on the page: bring the open
// menu (or the result of the last bulk listing) up to date
async function onListingsChange() {
    if (bulkBusy) return;
    try {
        if (!document.getElementById('bulkReview').hidden) {
            const run = bulkRun;
            const outdated = await countOutdatedLinks();
            if (run !== bulkRun) return;
            bulkOutdated = outdated;
            await refreshBulkPlan(run);
        } else if (!document.getElementById('bulkResult').hidden) {
            const data = bulkResultData;
            const plan = await apiRequest('/api/listings/bulk');
            if (data !== bulkResultData) return;
            const left = new Map([...plan.ready, ...plan.skipped, ...plan.unknown].map(s => [steamName(s), s.available]));
            for (const key of ['skipped', 'unknown', 'notConfirmed', 'failed']) {
                data[key] = data[key].filter(s => left.has(steamName(s))).map(s => ({ ...s, available: left.get(steamName(s)) }));
            }
            renderBulkResultLists();
        }
    } catch {
        // The menu keeps its old numbers; the server checks everything again before listing
    }
}

function setBulkBusy(busy) {
    bulkBusy = busy;
    for (const id of ['bulkStartBtn', 'bulkConfirmBtn', 'bulkRetryBtn', 'bulkCancelBtn', 'bulkTradeLink', ...BULK_PRICE_FIELDS]) {
        document.getElementById(id).disabled = busy;
    }
    if (!busy) updatePriceFields('bulk'); // the price fields not in use stay disabled
}

function closeBulkReview() {
    bulkRun++;
    clearTimeout(bulkTimer);
    document.getElementById('bulkReview').hidden = true;
    document.getElementById('bulkStatus').textContent = '';
}

async function refreshBulkPlan(run, retry = false) {
    clearTimeout(bulkTimer);
    const request = ++bulkRequest;
    const plan = await apiRequest(`/api/listings/bulk${retry ? '?retry=1' : ''}`);
    if (run !== bulkRun || bulkBusy || request !== bulkRequest) return;
    bulkPlan = plan;
    renderBulkReview();
    scheduleBulkPoll(run);
}

function scheduleBulkPoll(run) {
    if (!bulkPlan.unknown.some(s => s.pending)) return;
    bulkTimer = setTimeout(() => {
        if (run !== bulkRun) return;
        if (document.hidden) return scheduleBulkPoll(run);
        // A failed check is not worth a message: the next one follows shortly
        refreshBulkPlan(run).catch(() => { if (run === bulkRun && !bulkBusy) scheduleBulkPoll(run); });
    }, BULK_POLL_MS);
}

async function handleBulkStart(event) {
    event.preventDefault();
    const user = getSavedUser();
    if (!user) {
        showToast('Please sign in with Steam first to list your skins.');
        return;
    }
    const linkInput = document.getElementById('bulkTradeLink');
    const status = document.getElementById('bulkStatus');
    closeBulkReview();
    document.getElementById('bulkResult').hidden = true;
    const problem = tradeLinkProblem(linkInput.value.trim(), user.steamId);
    if (problem) {
        status.textContent = problem;
        linkInput.focus();
        return;
    }
    // Both forms must hold the new link: listing one skin with an older link
    // would put that older link back on every listing
    document.getElementById('sellerTradeLink').value = linkInput.value.trim();

    const run = bulkRun;
    bulkIncluded.clear();
    document.getElementById('bulkLists').replaceChildren();
    const startBtn = document.getElementById('bulkStartBtn');
    startBtn.disabled = true;
    status.textContent = 'Reading your Steam inventory. If the server was asleep, this can take up to a minute.';
    try {
        const outdated = await countOutdatedLinks();
        if (run !== bulkRun) return;
        bulkOutdated = outdated;
        await refreshBulkPlan(run);
        if (run === bulkRun) document.getElementById('bulkSummary').focus();
    } catch (err) {
        if (run === bulkRun) status.textContent = err.message;
    } finally {
        startBtn.disabled = false;
    }
}

async function handleBulkRetry() {
    const btn = document.getElementById('bulkRetryBtn');
    btn.disabled = true;
    try {
        await refreshBulkPlan(bulkRun, true);
    } catch (err) {
        showToast(err.message);
    } finally {
        btn.disabled = bulkBusy;
    }
}

async function handleBulkConfirm() {
    if (bulkBusy) return;
    const { going } = bulkSelection();
    const isUnknown = new Set(bulkPlan.unknown.map(steamName));
    const tradeLink = document.getElementById('bulkTradeLink').value.trim();
    const body = {
        ...askingPrice('bulk'),
        tradeLink,
        skins: going.map(steamName).filter(name => !isUnknown.has(name)),
        includeUnknown: going.map(steamName).filter(name => isUnknown.has(name))
    };
    clearTimeout(bulkTimer);
    setBulkBusy(true);
    const status = document.getElementById('bulkStatus');
    status.textContent = 'Listing your skins…';
    try {
        const data = await apiRequest('/api/listings/bulk', { method: 'POST', body: JSON.stringify(body) });
        closeBulkReview();
        renderBulkResult(data);
        myListingsLoaded = false;
        inventoryLoaded = false;
        loadListings();
        if (document.getElementById('showSkinsToggle').checked) importInventory();
    } catch (err) {
        status.textContent = `${err.message} Check the “My listings” tab to see what is up. Pressing the button again never lists a copy twice.`;
    } finally {
        setBulkBusy(false);
    }
}

function renderBulkResult(data) {
    bulkResultData = data;
    document.getElementById('bulkResultLists').replaceChildren(); // open/closed state starts fresh
    renderBulkResultLists();
    const title = document.getElementById('bulkResultTitle');
    title.textContent = data.message;
    document.getElementById('bulkResult').hidden = false;
    title.focus();
}

function renderBulkResultLists() {
    const data = bulkResultData;
    const groups = [];
    if (data.failed.length > 0) {
        groups.push(skinGroup('bulkDoneFailed', `${skinCount(data.failed.length)} not listed because of a problem`, null,
            data.failed.map(s => skinRow(s, s.reason))));
    }
    if (data.skipped.length > 0) groups.push(skippedGroup('bulkDoneSkipped', data.skipped));
    const waiting = [...data.unknown, ...data.notConfirmed];
    if (waiting.length > 0) {
        groups.push(skinGroup('bulkDoneWaiting', `${skinCount(waiting.length)} left out because the Steam price wasn’t known`,
            'Press “List all my skins” again to check their prices or list them anyway.',
            waiting.map(s => skinRow(s, s.steamPriceCents === null ? 'Steam price not known yet' : `${formatPrice(s.steamPriceCents)} on Steam`))));
    }
    if (data.listed.length > 0) {
        groups.push(skinGroup('bulkDoneListed', `${skinCount(data.listed.length)} listed`, null, data.listed.map(s => skinRow(s)), false));
    }
    document.getElementById('bulkResultLists').replaceChildren(...groups);
}

document.addEventListener('DOMContentLoaded', () => {
    // Right after an update the browser can hold an older copy of the page than of this script
    const form = document.getElementById('bulkForm');
    if (!form) return;
    form.addEventListener('submit', handleBulkStart);
    // Changing the link or price after the check starts over, so the summary is always what gets sent
    for (const id of ['bulkTradeLink', ...BULK_PRICE_FIELDS]) document.getElementById(id).addEventListener('input', closeBulkReview);
    document.addEventListener('mylistingschange', onListingsChange);
    document.getElementById('bulkConfirmBtn').addEventListener('click', handleBulkConfirm);
    document.getElementById('bulkRetryBtn').addEventListener('click', handleBulkRetry);
    document.getElementById('bulkCancelBtn').addEventListener('click', closeBulkReview);
});
