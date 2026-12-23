// --- SKIN MARKET PAGE ---
// Uses getSavedUser, apiRequest, loadMe, metalText, metalValueText and showToast from main.js

const RARITY_CLASSES = {
    Common: 'common',
    Uncommon: 'uncommon',
    Rare: 'rare',
    Epic: 'epic',
    Legendary: 'legendary'
};

let searchTimer;
let latestRequestId = 0;

function timeAgo(iso) {
    const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
    if (seconds < 60) return 'just now';
    const minutes = seconds / 60, hours = minutes / 60, days = hours / 24;
    if (minutes < 60) return `${Math.floor(minutes)} min ago`;
    if (hours < 24) return `${Math.floor(hours)} h ago`;
    if (days < 30) return `${Math.floor(days)} day${Math.floor(days) < 2 ? '' : 's'} ago`;
    return new Date(iso).toLocaleDateString();
}

function formatPrice(priceCents) {
    return (priceCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

// Small helper so user text is always set with textContent (never innerHTML)
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// Asks for a second click instead of a browser confirm() dialog, which some
// in-app browsers (Discord, the Steam client) block outright
function armButton(btn, confirmLabel, action) {
    const label = btn.textContent;
    let armed = false;
    let timer = null;
    btn.addEventListener('click', () => {
        if (!armed) {
            armed = true;
            btn.textContent = confirmLabel;
            timer = setTimeout(() => { armed = false; btn.textContent = label; }, 4000);
            return;
        }
        clearTimeout(timer);
        armed = false;
        btn.textContent = label;
        action();
    });
}

// A small form that opens inside a card's action area (replaces prompt())
function toggleInlinePanel(actions, build) {
    const existing = actions.querySelector('.inline-panel');
    if (existing) {
        existing.remove();
        return;
    }
    const panel = el('div', 'inline-panel');
    build(panel, () => panel.remove());
    actions.append(panel);
    panel.querySelector('input')?.focus();
}

function openSoldPanel(actions, listing) {
    const total = listing.quantity || 1;
    toggleInlinePanel(actions, (panel, close) => {
        const label = el('label', null, `How many did you trade away? (1–${total})`);
        const input = el('input');
        input.type = 'number';
        input.min = 1;
        input.max = total;
        input.step = 1;
        input.value = total;
        label.append(input);
        const confirmBtn = el('button', 'btn-small-inline primary', 'Confirm');
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
            const quantity = Math.floor(Number(input.value));
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > total) {
                showToast(`Please enter a number between 1 and ${total}.`);
                return;
            }
            close();
            markSold(listing, quantity);
        });
        const cancelBtn = el('button', 'btn-small-inline', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', close);
        panel.append(label, confirmBtn, cancelBtn);
    });
}

function openReportPanel(actions, listingId) {
    if (!getSavedUser()) {
        showToast('Please sign in with Steam first to report a listing.');
        return;
    }
    toggleInlinePanel(actions, (panel, close) => {
        const label = el('label', null, 'What\u2019s wrong with this listing? (optional)');
        const input = el('input');
        input.type = 'text';
        input.maxLength = 140;
        input.placeholder = 'e.g. asks for money, fake item';
        label.append(input);
        const sendBtn = el('button', 'btn-small-inline primary', 'Send report');
        sendBtn.type = 'button';
        sendBtn.addEventListener('click', () => {
            close();
            reportListing(listingId, input.value);
        });
        const cancelBtn = el('button', 'btn-small-inline', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', close);
        panel.append(label, sendBtn, cancelBtn);
    });
}

function createListingCard(listing, currentUser) {
    const rarityClass = RARITY_CLASSES[listing.rarity] || 'common';
    const card = el('div', `listing-card rarity-${rarityClass}`);

    // Steam's official color for this exact item wins over the generic rarity palette
    if (typeof listing.rarityColor === 'string' && /^#[0-9a-f]{6}$/i.test(listing.rarityColor)) {
        card.style.setProperty('--rarity-color', listing.rarityColor);
    }

    // The item's Steam icon, captured during the inventory check at listing time
    if (typeof listing.imageUrl === 'string'
        && listing.imageUrl.startsWith('https://community.cloudflare.steamstatic.com/economy/image/')) {
        const img = el('img', 'listing-img');
        img.src = listing.imageUrl;
        img.alt = '';
        img.loading = 'lazy';
        card.append(img);
    }

    const tags = el('div', 'listing-tags');
    if (listing.rarity) {
        tags.append(el('span', 'rarity-tag', listing.rarity));
    }
    if (listing.condition) {
        tags.append(el('span', 'condition-tag', listing.condition));
    }
    if (listing.statBoost) {
        tags.append(el('span', 'condition-tag', 'Stat Boost'));
    }
    if (listing.quantity > 1) {
        tags.append(el('span', 'mine-tag', `×${listing.quantity}`));
    }
    if (currentUser && currentUser.steamId === listing.sellerSteamId) {
        tags.append(el('span', 'mine-tag', 'Your listing'));
    }

    const inMetal = listing.priceScrap > 0;
    const priceLine = el('p', inMetal ? 'listing-price in-metal' : 'listing-price',
        (inMetal ? metalText(listing.priceScrap) : formatPrice(listing.priceCents)) + (listing.quantity > 1 ? ' each' : ''));

    card.append(
        tags,
        el('h3', null, listing.itemName),
        priceLine,
        el('p', 'listing-price-label', inMetal
            ? `in TF2 metal, ${metalValueText(listing.priceCents)}`
            : 'in skins, at Steam prices')
    );

    // Comparison with the Steam Community Market: a corner badge for scanning,
    // plus the Steam price in words so it can be read without hovering
    if (typeof listing.steamPriceCents === 'number' && listing.steamPriceCents > 0) {
        const diff = listing.steamPriceCents - listing.priceCents;
        const pct = Math.round(Math.abs(diff) / listing.steamPriceCents * 100);
        if (pct >= 3) {
            const badge = el('span', `discount-badge ${diff > 0 ? 'good' : 'bad'}`, `${diff > 0 ? '−' : '+'}${pct}%`);
            card.append(badge);
        }
        const steamPrice = formatPrice(listing.steamPriceCents);
        if (pct < 3) {
            card.append(el('p', 'steam-compare', `Close to the Steam price (${steamPrice})`));
        } else if (inMetal) {
            // The value of metal is an estimate, so the percentage is one too
            card.append(el('p', `steam-compare ${diff > 0 ? 'good' : 'bad'}`,
                `About ${pct}% ${diff > 0 ? 'below' : 'above'} the Steam price (${steamPrice})`));
        } else if (diff > 0) {
            const old = el('s', 'steam-price');
            old.append(el('span', 'sr-only', 'Steam price '), steamPrice);
            priceLine.append(' ', old);
            card.append(el('p', 'steam-compare good', `${pct}% below the Steam price`));
        } else {
            card.append(el('p', 'steam-compare bad', `${pct}% above the Steam price (${steamPrice})`));
        }
    }

    if (listing.note) {
        card.append(el('p', 'listing-note', listing.note));
    }

    const seller = el('a', 'listing-seller');
    seller.href = `https://steamcommunity.com/profiles/${encodeURIComponent(listing.sellerSteamId)}`;
    seller.target = '_blank';
    seller.rel = 'noopener noreferrer';
    seller.title = 'View seller\'s Steam profile';
    if (isSteamAvatar(listing.sellerAvatar)) {
        const avatar = el('img');
        avatar.src = listing.sellerAvatar;
        avatar.alt = '';
        avatar.width = 24;
        avatar.height = 24;
        seller.append(avatar);
    }
    seller.append(el('span', null, listing.sellerName));

    const listedDate = el('span', 'listing-date', `Listed ${timeAgo(listing.createdAt)}`);
    card.append(seller, listedDate);

    const actions = el('div', 'listing-actions');
    if (currentUser && currentUser.steamId === listing.sellerSteamId) {
        const soldBtn = el('button', 'btn-trade-offer', 'Mark as sold');
        soldBtn.type = 'button';
        if ((listing.quantity || 1) > 1) {
            soldBtn.addEventListener('click', () => openSoldPanel(actions, listing));
        } else {
            armButton(soldBtn, 'Click again to confirm', () => markSold(listing, 1));
        }
        const removeBtn = el('button', 'btn-remove', 'Remove listing');
        removeBtn.type = 'button';
        armButton(removeBtn, 'Click again to remove', () => removeListing(listing.id));
        actions.append(soldBtn, removeBtn);
    } else {
        if (listing.tradeLink && listing.tradeLink.startsWith('https://steamcommunity.com/tradeoffer/new/')) {
            const tradeBtn = el('a', 'btn-trade-offer', 'Send trade offer');
            tradeBtn.href = listing.tradeLink;
            tradeBtn.target = '_blank';
            tradeBtn.rel = 'noopener noreferrer';
            actions.append(tradeBtn);
        }
        const reportBtn = el('button', 'btn-report', 'Report this listing');
        reportBtn.type = 'button';
        reportBtn.addEventListener('click', () => openReportPanel(actions, listing.id));
        actions.append(reportBtn);
    }
    card.append(actions);

    return card;
}

const LISTINGS_PAGE_SIZE = 100; // matches the server
let currentPage = 0;
let shownCount = 0;

// Browse filters: request parameter -> the control that sets it
const FILTER_CONTROLS = {
    search: 'searchInput',
    rarity: 'rarityFilter',
    condition: 'conditionFilter',
    pay: 'payFilter',
    minPrice: 'minPrice',
    maxPrice: 'maxPrice',
    maxAgeDays: 'ageFilter',
    minDiscount: 'discountFilter'
};

function clearFilters() {
    for (const id of Object.values(FILTER_CONTROLS)) document.getElementById(id).value = '';
    clearTimeout(searchTimer);
    loadListings();
    document.getElementById('searchInput').focus();
}

// The display next to "Sign in to start listing": the three most valuable skins on the
// market right now. Without any, the drawing of the counter stays.
function fillGateCase(listings) {
    const box = document.getElementById('gateCase');
    if (!box || !box.hidden || getSavedUser()) return;
    const best = listings
        .filter(l => typeof l.imageUrl === 'string' && l.imageUrl.startsWith('https://community.cloudflare.steamstatic.com/economy/image/'))
        .sort((a, b) => (b.steamPriceCents || 0) - (a.steamPriceCents || 0))
        .slice(0, 3);
    if (best.length < 3) return;
    box.replaceChildren(...best.map(l => {
        const tile = el('div', `gate-skin rarity-${RARITY_CLASSES[l.rarity] || 'common'}`);
        if (/^#[0-9a-f]{6}$/i.test(l.rarityColor || '')) tile.style.setProperty('--rarity-color', l.rarityColor);
        const img = el('img');
        img.src = l.imageUrl;
        img.alt = '';
        tile.append(img);
        return tile;
    }));
    box.hidden = false;
    box.parentElement.querySelector('.drawing').setAttribute('hidden', '');
}

async function loadListings(append = false) {
    const grid = document.getElementById('listingsGrid');
    const status = document.getElementById('listingsStatus');
    const loadMoreBtn = document.getElementById('loadMoreBtn');
    const page = append ? currentPage + 1 : 0;
    const params = new URLSearchParams({
        sort: document.getElementById('sortSelect').value,
        page: String(page)
    });
    for (const [name, id] of Object.entries(FILTER_CONTROLS)) {
        const value = document.getElementById(id).value.trim();
        if (value) params.set(name, value);
    }
    const filtered = Object.keys(FILTER_CONTROLS).some(name => params.has(name));
    document.getElementById('clearFiltersBtn').hidden = !filtered;

    // Ignore older responses if the user keeps typing
    const requestId = ++latestRequestId;
    if (append) {
        loadMoreBtn.disabled = true;
    } else {
        status.textContent = 'Loading listings. If the server was asleep, this can take up to a minute.';
    }

    try {
        const listings = await apiRequest(`/api/listings?${params}`);
        if (requestId !== latestRequestId) return;

        fillGateCase(listings);
        const currentUser = getSavedUser();
        const cards = listings.map(listing => createListingCard(listing, currentUser));
        if (append) {
            grid.append(...cards);
        } else {
            grid.replaceChildren(...cards);
        }
        currentPage = page;
        shownCount = append ? shownCount + listings.length : listings.length;
        const more = listings.length === LISTINGS_PAGE_SIZE;
        loadMoreBtn.hidden = !more;
        document.getElementById('listingsEmpty').hidden = shownCount > 0 || filtered;
        status.textContent = shownCount === 0
            ? (filtered ? 'No listings match. Try fewer filters.' : '')
            : `${shownCount}${more ? '+' : ''} listing${shownCount === 1 ? '' : 's'}`;
        if (params.has('minDiscount')) status.textContent += (shownCount === 0 ? '' : '.') + ' Skins without a known Steam price are left out.';
    } catch (err) {
        if (requestId !== latestRequestId) return;
        if (append) showToast(err.message); else status.textContent = err.message;
    } finally {
        loadMoreBtn.disabled = false;
    }
}

// Tells other parts of the page (the bulk-listing menu) that the seller's listings changed
function announceListingsChange() {
    document.dispatchEvent(new Event('mylistingschange'));
}

// --- ASKING PRICE: SKINS OR TF2 METAL ---
// Both listing forms have the same price fields; their ids start with "item" or "bulk"
let refinedCents = null; // what 1 refined is worth, from the server
const priceField = (form, name) => document.getElementById(form + name);
const paysInMetal = form => priceField(form, 'Pay').value === 'metal';

function askedScrap(form) {
    const amount = name => Number(priceField(form, name).value) || 0;
    return amount('Refined') * 9 + amount('Reclaimed') * 3 + amount('Scrap');
}

// The part of a listing request that says what the seller wants
function askingPrice(form) {
    return paysInMetal(form) ? { priceScrap: askedScrap(form) } : { price: priceField(form, 'Price').value };
}

function askingPriceText(form) {
    return paysInMetal(form)
        ? metalText(askedScrap(form))
        : formatPrice(Math.round(Number(priceField(form, 'Price').value) * 100));
}

function focusPrice(form) {
    priceField(form, paysInMetal(form) ? 'Refined' : 'Price').focus({ preventScroll: true });
}

function updatePriceFields(form) {
    const metal = paysInMetal(form);
    priceField(form, 'PriceGroup').hidden = metal;
    priceField(form, 'Metal').hidden = !metal;
    // The browser skips disabled fields when it checks the form
    priceField(form, 'Price').disabled = metal;
    for (const name of ['Refined', 'Reclaimed', 'Scrap']) priceField(form, name).disabled = !metal;

    const scrap = askedScrap(form);
    const problem = scrap < 1 ? 'Enter at least 1 scrap.' : scrap > 9000 ? 'The highest metal price is 1,000 refined.' : '';
    priceField(form, 'Scrap').setCustomValidity(problem);
    priceField(form, 'MetalTotal').textContent = problem || !Number.isInteger(scrap)
        ? problem || 'Use whole numbers.'
        : `Buyers pay ${metalText(scrap)} for each copy${refinedCents ? `, worth ${metalValueText(scrap * refinedCents / 9)}` : ''}.`;
}

function initPriceFields(form) {
    for (const name of ['Pay', 'Refined', 'Reclaimed', 'Scrap']) {
        priceField(form, name).addEventListener('input', () => updatePriceFields(form));
    }
    updatePriceFields(form);
}

async function handleListingSubmit(event) {
    event.preventDefault();

    if (!getSavedUser()) {
        showToast('Please sign in with Steam first to list a skin.');
        return;
    }

    if (!selectedInvItem) {
        showToast('Pick a skin from your inventory first.');
        return;
    }

    const form = event.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
        const data = await apiRequest('/api/listings', {
            method: 'POST',
            body: JSON.stringify({
                itemName: selectedInvItem.name,
                marketName: selectedInvItem.marketName,
                quantity: Math.max(1, parseInt(document.getElementById('itemQty').value, 10) || 1),
                ...askingPrice('item'),
                note: document.getElementById('itemNote').value,
                tradeLink: document.getElementById('sellerTradeLink').value.trim()
            })
        });
        showToast(data.message || 'Your skin is now listed!');

        // Clear the selection so the next listing is a conscious pick; the trade link stays
        selectedInvItem = null;
        document.querySelectorAll('.inv-tile.selected').forEach(t => t.classList.remove('selected'));
        document.getElementById('selectedItemBox').style.display = 'none';
        ['itemPrice', 'itemRefined', 'itemReclaimed', 'itemScrap', 'itemNote'].forEach(id => {
            document.getElementById(id).value = '';
        });
        updatePriceFields('item');
        document.getElementById('noteCounter').textContent = '0/140';
        document.getElementById('qtyGroup').style.display = 'none';
        document.getElementById('itemQty').value = 1;
        myListingsLoaded = false;
        loadListings();
        importInventory(); // refresh the grid so the remaining counts are right
        announceListingsChange();
    } catch (err) {
        showToast(err.message);
    } finally {
        submitBtn.disabled = false;
    }
}

async function reportListing(listingId, reason) {
    try {
        const data = await apiRequest(`/api/listings/${encodeURIComponent(listingId)}/report`, {
            method: 'POST',
            body: JSON.stringify({ reason: reason.trim().slice(0, 140) })
        });
        showToast(data.message || 'Report received.');
    } catch (err) {
        showToast(err.message);
    }
}

// --- STEAM INVENTORY GRID ---
// Versions of one skin (condition, Stat Boost) share a name; the full Steam name tells them apart
function steamName(item) {
    return item.marketName || item.name + (item.condition ? `, ${item.condition}` : '') + (item.statBoost ? ', Stat Boost' : '');
}

let selectedInvItem = null;

let invItems = [];

function renderInventoryGrid(items) {
    invItems = items;
    const filterInput = document.getElementById('invFilter');
    if (filterInput) {
        filterInput.style.display = items.length > 8 ? 'block' : 'none';
    }
    drawInventoryTiles(items);
}

function drawInventoryTiles(items) {
    const grid = document.getElementById('inventoryGrid');
    grid.replaceChildren(...items.map(item => {
        const tile = el('div', 'inv-tile');
        tile.setAttribute('role', 'option');
        const isSelected = !!selectedInvItem && steamName(selectedInvItem) === steamName(item);
        tile.setAttribute('aria-selected', String(isSelected));
        if (isSelected) tile.classList.add('selected');
        tile.tabIndex = 0;

        if (item.image) {
            const img = el('img');
            img.src = item.image;
            img.alt = '';
            img.loading = 'lazy';
            tile.append(img);
        }
        const name = el('div', 'inv-name', item.name);
        if (item.color && /^#[0-9a-f]{6}$/i.test(item.color)) tile.style.setProperty('--rarity-color', item.color);
        tile.append(name);

        const left = item.available ?? item.count;
        const metaParts = [item.condition, item.rarity, item.statBoost ? 'Stat Boost' : null,
            left < item.count ? `${left} of ${item.count} left` : (item.count > 1 ? `${item.count} left` : null)].filter(Boolean);
        if (metaParts.length) tile.append(el('div', 'inv-meta', metaParts.join(' · ')));

        const choose = () => selectInvItem(item, tile);
        tile.addEventListener('click', choose);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
        return tile;
    }));
    grid.style.display = 'grid';
}

function onInvFilter() {
    const term = document.getElementById('invFilter').value.trim().toLowerCase();
    drawInventoryTiles(term ? invItems.filter(i => i.name.toLowerCase().includes(term)) : invItems);
}

function selectInvItem(item, tile) {
    selectedInvItem = item;
    document.querySelectorAll('.inv-tile.selected').forEach(t => {
        t.classList.remove('selected');
        t.setAttribute('aria-selected', 'false');
    });
    // Skins picked from the "List all my skins" results have no tile
    tile?.classList.add('selected');
    tile?.setAttribute('aria-selected', 'true');

    const panel = document.getElementById('selectedItemPanel');
    panel.replaceChildren();
    if (item.image) {
        const img = el('img');
        img.src = item.image;
        img.alt = '';
        panel.append(img);
    }
    const info = el('div');
    const name = el('div', 'inv-name', item.name);
    info.append(name);
    const metaParts = [item.condition, item.rarity, item.statBoost ? 'Stat Boost' : null].filter(Boolean);
    if (metaParts.length) info.append(el('div', 'inv-meta', metaParts.join(' · ')));

    // Steam's price for this exact item, as a guide for the asking value
    const priceLine = el('div', 'inv-meta', 'Steam price: checking…');
    info.append(priceLine);
    apiRequest(`/api/steam-price?name=${encodeURIComponent(steamName(item))}`)
        .then(d => {
            priceLine.textContent = d.cents > 0
                ? `Steam price: ${formatPrice(d.cents)}. Ask a little less to trade fast.`
                : 'Steam price: unknown for this item';
        })
        .catch(() => { priceLine.remove(); });
    panel.append(info);
    document.getElementById('selectedItemBox').style.display = 'block';

    // Stacks: let the seller pick how many to list
    const left = item.available ?? item.count;
    const qtyGroup = document.getElementById('qtyGroup');
    const qtyInput = document.getElementById('itemQty');
    if (left > 1) {
        qtyGroup.style.display = 'block';
        qtyInput.max = left;
        qtyInput.value = 1;
        document.getElementById('qtyLabel').textContent = `Quantity (max ${left})`;
    } else {
        qtyGroup.style.display = 'none';
        qtyInput.value = 1;
    }
}

let inventoryLoaded = false;

async function importInventory() {
    if (!getSavedUser()) {
        showToast('Please sign in with Steam first to see your skins.');
        return;
    }
    // Right after a deploy, the browser can hold an older copy of the page than of
    // this script. Bail out with a hint instead of crashing on a missing container.
    if (!document.getElementById('inventoryGrid') || !document.getElementById('selectedItemPanel')) {
        showToast('The site just updated. Please refresh the page (Ctrl+F5) and try again.');
        return;
    }
    const hint = document.getElementById('importHint');
    const grid = document.getElementById('inventoryGrid');
    hint.textContent = 'Opening your stash… (this can take a few seconds)';
    showSkeletonTiles(grid);

    try {
        const data = await apiRequest('/api/inventory');
        if (data.items.length === 0) {
            hint.textContent = 'No tradable PAYDAY 2 items found in your inventory.';
            return;
        }
        renderInventoryGrid(data.items);
        inventoryLoaded = true;
        hint.textContent = `${data.items.length} items. Click one to select it. Name, condition and rarity are locked to Steam’s data.`;
    } catch (err) {
        hint.textContent = 'Could not load your inventory. Make sure it is set to public, then try again.';
        showToast(err.message);
    } finally {
        clearSkeletonTiles(grid);
    }
}

// The toggle decides whether the user's skins are loaded and shown at all.
// The choice is remembered on this device.
function onSkinsToggle() {
    const toggle = document.getElementById('showSkinsToggle');
    if (toggle.checked && !getSavedUser()) {
        toggle.checked = false;
        showToast('Please sign in with Steam first to see your skins.');
        return;
    }
    try { localStorage.setItem('pd2_show_skins', toggle.checked ? '1' : '0'); } catch {}
    if (toggle.checked) {
        importInventory();
    } else {
        document.getElementById('inventoryGrid').style.display = 'none';
        document.getElementById('invFilter').style.display = 'none';
        document.getElementById('importHint').textContent = 'Tick the box to load your skins from Steam.';
    }
}

// --- MARKET TABS ---
// No section may have the same id as its tab's #hash: the browser would scroll down to it
// when the page opens. So the section is looked up through the tab button instead.
const TABS = ['browse', 'sell', 'mine'];
const tabSection = tab => document.getElementById(document.getElementById(`tab-${tab}`).getAttribute('aria-controls'));
let myListingsLoaded = false;

// The market opens on Browse. Exceptions: an address like market.html#sell, and coming
// back from a sign-in that was started on another tab.
const LOGIN_TAB_KEY = 'pd2_login_tab';
function initialTab() {
    let fromLogin = null;
    try {
        fromLogin = sessionStorage.getItem(LOGIN_TAB_KEY);
        sessionStorage.removeItem(LOGIN_TAB_KEY); // counts once, also when the sign-in was cancelled
    } catch {}
    const fromHash = window.location.hash.replace('#', '');
    if (TABS.includes(fromHash)) return fromHash;
    return TABS.includes(fromLogin) && getSavedUser() ? fromLogin : 'browse';
}

// Signed out: an invitation to sign in takes the place of the listing forms
function showLoginGates() {
    if (getSavedUser()) return;
    document.querySelectorAll('.gate').forEach(gate => { gate.hidden = false; });
    document.querySelectorAll('.needs-login').forEach(part => { part.hidden = true; });
    document.querySelectorAll('.steam-login-btn').forEach(button => button.addEventListener('click', () => {
        const tab = document.querySelector('.market-tab.active')?.dataset.tab;
        try { sessionStorage.setItem(LOGIN_TAB_KEY, tab); } catch {}
    }));
}

function switchTab(tab) {
    for (const key of TABS) {
        tabSection(key).hidden = key !== tab;
        const tabBtn = document.querySelector(`.market-tab[data-tab="${key}"]`);
        tabBtn.classList.toggle('active', key === tab);
        tabBtn.setAttribute('aria-selected', String(key === tab));
        tabBtn.tabIndex = key === tab ? 0 : -1;
    }
    history.replaceState(null, '', tab === 'browse' ? window.location.pathname : `#${tab}`);
    if (tab === 'sell' && document.getElementById('showSkinsToggle').checked && !inventoryLoaded) {
        importInventory();
    }
    if (tab === 'mine' && !myListingsLoaded) {
        loadMyListings();
    }
}

async function loadMyListings() {
    const grid = document.getElementById('myListingsGrid');
    const status = document.getElementById('myListingsStatus');
    const currentUser = getSavedUser();
    if (!currentUser) {
        status.textContent = ''; // the sign-in panel says what to do
        document.getElementById('removeAllBox').hidden = true;
        grid.replaceChildren();
        return;
    }
    status.textContent = 'Fetching your listings…';
    try {
        const listings = await apiRequest('/api/listings/mine');
        grid.replaceChildren(...listings.map(l => createListingCard(l, currentUser)));
        myListingsLoaded = true;
        myListings = listings;
        const removeAllBox = document.getElementById('removeAllBox');
        removeAllBox.hidden = listings.length === 0;
        removeAllBox.querySelector('.inline-panel')?.remove(); // its numbers may be out of date
        status.textContent = listings.length === 0
            ? 'You have nothing listed right now.'
            : `${listings.length} active listing${listings.length === 1 ? '' : 's'}`;
    } catch (err) {
        status.textContent = err.message;
    }
}

function initNoteCounter() {
    const note = document.getElementById('itemNote');
    const counter = document.getElementById('noteCounter');
    if (!note || !counter) return;
    const update = () => { counter.textContent = `${note.value.length}/140`; };
    note.addEventListener('input', update);
    update();
}

async function markSold(listing, quantity) {
    try {
        const data = await apiRequest(`/api/listings/${encodeURIComponent(listing.id)}/sold`, {
            method: 'POST',
            body: JSON.stringify({ quantity })
        });
        showToast(data.message);
        myListingsLoaded = false;
        inventoryLoaded = false;
        loadListings();
        announceListingsChange();
        if (!document.getElementById('mylistings').hidden) {
            loadMyListings();
        }
    } catch (err) {
        showToast(err.message);
    }
}

let myListings = [];

// Says exactly how much goes before anything is removed
function openRemoveAllPanel() {
    toggleInlinePanel(document.getElementById('removeAllBox'), (panel, close) => {
        const n = myListings.length;
        const copies = myListings.reduce((sum, l) => sum + (l.quantity || 1), 0);
        const label = el('p', null, `Remove ${n === 1 ? 'your listing' : `all ${n} of your listings`} `
            + `(${copies.toLocaleString('en-US')} ${copies === 1 ? 'copy' : 'copies'})? The prices and notes you set are lost. Your skins stay in your Steam inventory.`);
        const confirmBtn = el('button', 'btn-remove', n === 1 ? 'Yes, remove it' : `Yes, remove all ${n}`);
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
            confirmBtn.disabled = true;
            close();
            sendRemoval('/api/listings/mine');
        });
        const cancelBtn = el('button', 'btn-small-inline', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
            close();
            document.getElementById('removeAllBtn').focus();
        });
        panel.append(label, confirmBtn, cancelBtn);
    });
}

function removeListing(listingId) {
    return sendRemoval(`/api/listings/${encodeURIComponent(listingId)}`);
}

async function sendRemoval(path) {
    try {
        const data = await apiRequest(path, { method: 'DELETE' });
        showToast(data.message || 'Listing removed.');
        myListingsLoaded = false;
        inventoryLoaded = false;
        loadListings();
        announceListingsChange();
        if (!document.getElementById('mylistings').hidden) {
            loadMyListings();
        }
        if (document.getElementById('showSkinsToggle').checked && !tabSection('sell').hidden) {
            importInventory();
        }
    } catch (err) {
        showToast(err.message);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    showLoginGates();
    document.getElementById('listingForm').addEventListener('submit', handleListingSubmit);
    document.querySelectorAll('.market-tab').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        // Left and right arrows move between tabs
        btn.addEventListener('keydown', e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const tabs = [...document.querySelectorAll('.market-tab')];
            const next = tabs[(tabs.indexOf(btn) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
            switchTab(next.dataset.tab);
            next.focus();
        });
    });
    document.getElementById('emptyListBtn').addEventListener('click', () => {
        switchTab('sell');
        document.getElementById('tab-sell').focus();
    });
    const skinsToggle = document.getElementById('showSkinsToggle');
    skinsToggle.addEventListener('change', onSkinsToggle);
    try {
        skinsToggle.checked = localStorage.getItem('pd2_show_skins') === '1' && !!getSavedUser();
    } catch {}
    initNoteCounter();
    // Right after an update the browser can hold an older copy of the page than of this script
    if (document.getElementById('itemPay')) {
        for (const form of ['item', 'bulk']) initPriceFields(form);
        loadMe().then(me => {
            refinedCents = me?.refinedCents || null;
            for (const form of ['item', 'bulk']) updatePriceFields(form);
        });
    }
    document.getElementById('invFilter').addEventListener('input', onInvFilter);
    // Press "/" anywhere on the Browse tab to jump into the search box
    document.addEventListener('keydown', e => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA')) return;
        if (document.getElementById('listings').hidden) return;
        e.preventDefault();
        document.getElementById('searchInput').focus();
    });
    for (const id of ['sortSelect', 'rarityFilter', 'conditionFilter', 'payFilter', 'ageFilter', 'discountFilter']) {
        document.getElementById(id).addEventListener('change', () => loadListings());
    }
    document.getElementById('clearFiltersBtn').addEventListener('click', clearFilters);
    document.getElementById('removeAllBtn').addEventListener('click', openRemoveAllPanel);
    document.getElementById('loadMoreBtn').addEventListener('click', () => loadListings(true));
    // Typed filters wait for a short pause in the typing
    for (const id of ['searchInput', 'minPrice', 'maxPrice']) {
        document.getElementById(id).addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => loadListings(), 300);
        });
    }

    try { localStorage.removeItem('pd2_market_tab'); } catch {} // the last tab is no longer remembered
    switchTab(initialTab());
    loadListings();
});
