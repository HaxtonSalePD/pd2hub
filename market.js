// --- SKIN MARKET PAGE ---
// Uses getSavedUser, apiRequest, keepTrying, metalText, metalValueText and showToast from main.js.
// The "List skins" tab is in market-sell.js, and the large view of one skin in market-view.js.

const RARITY_CLASSES = {
    Common: 'common',
    Uncommon: 'uncommon',
    Rare: 'rare',
    Epic: 'epic',
    Legendary: 'legendary'
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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

// --- WHAT TF2 METAL IS WORTH ---
const METAL_RATE_REFRESH_MS = 5 * 60 * 1000;
let refinedCents = null; // what 1 refined metal is worth, from the server

// A dollar price in the closest amount of metal. Above 10 refined, the small change is left out.
function centsInMetal(cents) {
    const scrap = Math.max(Math.round(cents * 9 / refinedCents), 1);
    return metalText(scrap > 90 ? Math.round(scrap / 9) * 9 : scrap);
}

// Fills in the metal value of a price in dollars. The price can be there before the rate is.
function showMetalWorth(places) {
    if (!refinedCents) return;
    for (const place of places) {
        const line = place.querySelector('.listing-metal');
        if (line) line.textContent = `about ${centsInMetal(Number(line.dataset.cents))} in TF2 metal`;
    }
}

async function loadMetalRate() {
    try {
        const rate = await apiRequest('/api/metal-rate');
        if (!(rate.refinedCents > 0)) return;
        refinedCents = rate.refinedCents;
        for (const [name, cents] of [['Scrap', refinedCents / 9], ['Reclaimed', refinedCents / 3], ['Refined', refinedCents]]) {
            document.querySelector(`#now${name} strong`).textContent = `$${(cents / 100).toFixed(4)}`;
        }
        document.getElementById('nowKey').hidden = !rate.keyRefined;
        if (rate.keyRefined) document.querySelector('#nowKey strong').textContent = `${rate.keyRefined}\u00a0ref, ${formatPrice(rate.keyCents)}`;
        document.getElementById('metalNow').hidden = false;
        showMetalWorth([document.getElementById('viewText')]);
        updatePriceFields(); // the "List skins" tab shows metal values too
    } catch {
        // Everything else works without it, and the next try follows
        if (!refinedCents) document.getElementById('metalNow').hidden = true;
    }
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
    const name = btn.getAttribute('aria-label'); // screen readers say this instead of the text
    const show = text => {
        btn.textContent = text;
        if (name) btn.setAttribute('aria-label', text === label ? name : `${text}: ${name}`);
    };
    let armed = false;
    let timer = null;
    // Holding Enter down presses a button many times, which must not count as the second click
    btn.addEventListener('keydown', event => { if (event.repeat) event.preventDefault(); });
    btn.addEventListener('click', () => {
        if (!armed) {
            armed = true;
            show(confirmLabel);
            timer = setTimeout(() => { armed = false; show(label); }, 4000);
            return;
        }
        clearTimeout(timer);
        armed = false;
        show(label);
        action();
    });
}

// A small form that opens inside a card's action area (replaces prompt()). Enter presses its main
// button, and when it closes, the keyboard is back on the button that opened it.
function toggleInlinePanel(actions, build) {
    const existing = actions.querySelector('.inline-panel');
    if (existing) {
        existing.remove();
        return;
    }
    const panel = el('div', 'inline-panel');
    const opener = document.activeElement;
    build(panel, () => {
        // A button in it that is switched off by now has already lost the keyboard
        const inside = panel.contains(document.activeElement) || document.activeElement === document.body;
        panel.remove();
        if (inside) opener?.focus({ preventScroll: true });
    });
    actions.append(panel);
    const input = panel.querySelector('input');
    input?.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) panel.querySelector('.primary').click(); // only a new press, not the one that opened this
    });
    input?.focus();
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
    // Anyone can report. Signed out, the server needs a reason and stores nothing about the sender.
    const signedIn = !!getSavedUser();
    toggleInlinePanel(actions, (panel, close) => {
        const label = el('label', null, 'What\u2019s wrong with this listing?' + (signedIn ? ' (optional)' : ''));
        const input = el('input');
        input.type = 'text';
        input.maxLength = 500;
        input.placeholder = 'e.g. asks for money, fake item';
        label.append(input);
        const sendBtn = el('button', 'btn-small-inline primary', 'Send report');
        sendBtn.type = 'button';
        sendBtn.addEventListener('click', async () => {
            if (!signedIn && input.value.trim().length < 3) {
                showToast('Please say what is wrong with this listing.');
                input.focus();
                return;
            }
            const giveBack = holdFocus(panel);
            sendBtn.disabled = true;
            if (await reportListing(listingId, input.value)) close();
            else {
                sendBtn.disabled = false; // what was typed is still there to send again
                giveBack(sendBtn);
            }
        });
        const cancelBtn = el('button', 'btn-small-inline', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', close);
        panel.append(label, sendBtn, cancelBtn);
    });
}

// --- LISTING CARDS ---
const DAY_MS = 24 * 60 * 60 * 1000;
const LISTING_DAYS = 30; // listings expire after this many days (see the rules page)
const PROMOTION_DAYS = 7; // how long a promoted listing comes first; matches the server

// "KSP | Machine Goat" -> the weapon and the name of the skin; some items have no weapon
function splitName(itemName) {
    const at = itemName.indexOf(' | ');
    return at < 0 ? { weapon: '', skin: itemName } : { weapon: itemName.slice(0, at), skin: itemName.slice(at + 3) };
}

// The heading holds the full name for screen readers, set in two sizes. With onOpen, it is a button.
function skinHeading(listing, onOpen) {
    const { weapon, skin } = splitName(listing.itemName);
    const heading = el('h3', 'skin-title');
    const name = onOpen ? el('button', 'card-open') : heading;
    if (weapon) name.append(el('span', 'skin-weapon', weapon), el('span', 'sr-only', ' | '));
    name.append(el('span', 'skin-name', skin));
    if (onOpen) {
        name.type = 'button';
        name.setAttribute('aria-haspopup', 'dialog');
        name.addEventListener('click', onOpen);
        heading.append(name);
    }
    return heading;
}

// The skin under a light in its rarity colour
function skinPicture(listing, className) {
    const box = el('div', className);
    const img = skinImage(listing.imageUrl, listing.imageLargeUrl);
    if (img) {
        img.classList.add('listing-img');
        box.append(img);
    }
    return box;
}

function newCard(className, listing) {
    const card = el('div', `${className} rarity-${RARITY_CLASSES[listing.rarity] || 'common'}`);
    // Steam's official color for this exact item wins over the generic rarity palette
    if (typeof listing.rarityColor === 'string' && /^#[0-9a-f]{6}$/i.test(listing.rarityColor)) {
        card.style.setProperty('--rarity-color', listing.rarityColor);
    }
    return card;
}

// The metal a price asks for, as Steam's own pictures (taken from the rate bar on this page).
// More than four pieces would not fit, so then one of the biggest kind stands for them.
function metalPieces(scrap) {
    const box = el('span', 'metal-pieces');
    box.setAttribute('aria-hidden', 'true');
    let kinds = [
        ...Array(Math.floor(scrap / 9)).fill('refined'),
        ...Array(Math.floor(scrap % 9 / 3)).fill('reclaimed'),
        ...Array(scrap % 3).fill('scrap')
    ];
    if (kinds.length > 4) kinds = kinds.slice(0, 1);
    for (const kind of kinds) {
        const picture = document.querySelector(`#metalNow .metal-${kind}`)?.cloneNode();
        if (picture) box.append(picture);
    }
    return box;
}

const conditionText = listing => [listing.condition, listing.statBoost ? 'Stat Boost' : null].filter(Boolean).join(' · ');
const priceText = listing => (listing.priceScrap > 0 ? metalText(listing.priceScrap) : formatPrice(listing.priceCents))
    + (listing.quantity > 1 ? ' each' : '');
const isMine = (listing, user) => !!user && user.steamId === listing.sellerSteamId;

// "Mark as sold" and "Remove", for the seller. Small forms open in `panelHost`.
function ownerButtons(listing, panelHost) {
    const soldBtn = el('button', 'btn-trade-offer', 'Mark as sold');
    soldBtn.type = 'button';
    if ((listing.quantity || 1) > 1) {
        soldBtn.addEventListener('click', () => openSoldPanel(panelHost, listing));
    } else {
        armButton(soldBtn, 'Click again to confirm', () => markSold(listing, 1));
    }
    const removeBtn = el('button', 'btn-remove', 'Remove');
    removeBtn.type = 'button';
    removeBtn.setAttribute('aria-label', `Remove ${listing.itemName} from the market`);
    armButton(removeBtn, 'Click again', () => removeListing(listing.id));
    return [soldBtn, removeBtn];
}

// How the price compares with the Steam Community Market, or null if Steam's price isn't known.
// The value of metal is an estimate, so the percentage is one too.
function steamComparison(listing) {
    if (!(listing.steamPriceCents > 0)) return null;
    const diff = listing.steamPriceCents - listing.priceCents;
    const pct = Math.round(Math.abs(diff) / listing.steamPriceCents * 100);
    const steamPrice = formatPrice(listing.steamPriceCents);
    if (pct < 3) return { pct: 0, steamPrice, text: `Close to the Steam price (${steamPrice})`, tone: '' };
    const shown = diff > 0 ? Math.min(pct, 99) : pct; // nothing here is free, so never "100% below"
    const inWords = `${shown}% ${diff > 0 ? 'below' : 'above'} the Steam price`;
    return { pct: shown, steamPrice, inWords, text: `${listing.priceScrap > 0 ? 'About ' : ''}${inWords} (${steamPrice})`,
        badge: `${diff > 0 ? '−' : '+'}${shown}%`, tone: diff > 0 ? 'good' : 'bad' };
}

// The labels in the corners of the picture
function cardTags(listing) {
    const tags = [];
    if (listing.rarity) tags.push(el('span', 'rarity-tag', listing.rarity));
    if (listing.quantity > 1) tags.push(el('span', 'copies-tag', `${listing.quantity} copies`));
    if (listing.promotedUntil) tags.push(el('span', 'promoted-tag', 'Promoted'));
    const steam = steamComparison(listing);
    if (steam?.badge) {
        const badge = el('span', `discount-badge ${steam.tone}`);
        const sign = el('span', null, steam.badge);
        sign.setAttribute('aria-hidden', 'true');
        badge.append(sign, el('span', 'sr-only', steam.inWords));
        tags.push(badge);
    }
    return tags;
}

// The card shows the price and what it is paid in; the large view adds the comparisons in words
function priceBlock(listing, full = false) {
    const inMetal = listing.priceScrap > 0;
    const steam = steamComparison(listing);
    const cost = el('div', 'listing-cost');
    const priceLine = el('p', inMetal ? 'listing-price in-metal' : 'listing-price', priceText(listing));
    if (inMetal) cost.append(metalPieces(listing.priceScrap));
    if (!inMetal && steam?.tone === 'good') {
        const old = el('s', 'steam-price');
        old.append(el('span', 'sr-only', 'Steam price '), steam.steamPrice);
        priceLine.append(' ', old);
    }
    cost.append(priceLine, el('p', 'listing-price-label', inMetal
        ? `in TF2 metal, ${metalValueText(listing.priceCents)}`
        : 'in skins, at Steam prices'));
    if (!full) return cost;
    if (!inMetal) {
        const metalLine = el('p', 'listing-metal');
        metalLine.dataset.cents = listing.priceCents;
        cost.append(metalLine);
        showMetalWorth([cost]);
    }
    if (steam) cost.append(el('p', `steam-compare ${steam.tone}`, steam.text));
    return cost;
}

function sellerLink(listing, currentUser) {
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
    seller.append(el('span', null, isMine(listing, currentUser) ? 'Your listing' : listing.sellerName));
    return seller;
}

function tradeButton(listing) {
    if (!listing.tradeLink?.startsWith('https://steamcommunity.com/tradeoffer/new/')) return null;
    const button = el('a', 'btn-trade-offer', 'Send trade offer');
    button.href = listing.tradeLink;
    button.target = '_blank';
    button.rel = 'noopener noreferrer';
    return button;
}

// The form opens inside `actions`. Without a text, the button is only a flag.
function reportButton(listing, actions, className, text) {
    const button = el('button', className, text);
    button.type = 'button';
    if (!text) {
        button.title = 'Report this listing';
        button.setAttribute('aria-label', `Report ${listing.itemName}`);
    }
    button.addEventListener('click', () => openReportPanel(actions, listing.id));
    return button;
}

// Browse: one card per listing. Clicking it opens the large view (market-view.js).
function createListingCard(listing, currentUser) {
    const card = newCard(listing.promotedUntil ? 'listing-card promoted' : 'listing-card', listing);
    const show = skinPicture(listing, 'listing-show');
    show.append(...cardTags(listing));
    card.append(show, skinHeading(listing, () => openSkinView(listing)), el('p', 'listing-condition', conditionText(listing)), priceBlock(listing));
    if (listing.note) card.append(el('p', 'listing-note', listing.note));

    const actions = el('div', 'listing-actions');
    const foot = el('div', 'listing-foot');
    foot.append(sellerLink(listing, currentUser), el('span', 'listing-date', timeAgo(listing.createdAt)));
    if (isMine(listing, currentUser)) {
        actions.append(...ownerButtons(listing, actions));
    } else {
        const trade = tradeButton(listing);
        if (trade) actions.append(trade);
        foot.append(reportButton(listing, actions, 'btn-flag'));
    }
    card.append(foot, actions);
    return card;
}

// Days until the listing expires by itself, by the calendar: 0 is today, 1 is tomorrow.
// Rounded, because a day on which the clocks change is not 24 hours long.
function daysLeft(listing) {
    const midnight = time => new Date(time).setHours(0, 0, 0, 0);
    const expires = new Date(listing.createdAt).getTime() + LISTING_DAYS * DAY_MS;
    return Math.min(Math.max(Math.round((midnight(expires) - midnight(Date.now())) / DAY_MS), 0), LISTING_DAYS);
}

const promotedText = listing => `Until ${new Date(listing.promotedUntil).toLocaleDateString()}`;

// Says what a promotion does before one is used
function promoteButton(listing, row) {
    const button = el('button', 'btn-small', 'Promote');
    button.type = 'button';
    button.setAttribute('aria-label', `Promote ${listing.itemName}`);
    button.addEventListener('click', () => toggleInlinePanel(row, (panel, close) => {
        const left = daysLeft(listing);
        const text = el('p', null, `This listing comes first on the market for ${PROMOTION_DAYS} days and gets a “Promoted” label. `
            + `It uses 1 of your ${promotionsLeft} promotion${promotionsLeft === 1 ? '' : 's'}.`
            + (left < PROMOTION_DAYS ? ` This listing ends ${left === 0 ? 'today' : `in ${left} day${left === 1 ? '' : 's'}`}, and its promotion ends with it.` : ''));
        const confirmBtn = el('button', 'btn-small-inline primary', 'Promote it');
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
            confirmBtn.disabled = true;
            promoteListing(listing).finally(close);
        });
        const cancelBtn = el('button', 'btn-small-inline', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => { close(); button.focus(); });
        panel.append(text, confirmBtn, cancelBtn);
    }));
    return button;
}

// My listings: a compact row, made for managing many at once
function createMyRow(listing) {
    const row = newCard('my-row', listing);
    const info = el('div', 'my-info');
    const copies = listing.quantity > 1 ? `${listing.quantity} copies` : '1 copy';
    info.append(skinHeading(listing), el('p', 'listing-condition', [conditionText(listing), copies].filter(Boolean).join(' · ')));
    const price = el('p', 'my-price');
    if (listing.priceScrap > 0) price.append(metalPieces(listing.priceScrap));
    price.append(el('strong', null, priceText(listing)));
    info.append(price);
    if (listing.note) {
        const note = el('p', 'my-note', listing.note);
        note.title = listing.note;
        info.append(note);
    }
    if (listing.promotedUntil) info.append(el('p', 'my-promoted', `Promoted ${promotedText(listing).toLowerCase()}`));

    const left = daysLeft(listing);
    const life = el('div', left <= 3 ? 'my-life soon' : 'my-life');
    const track = el('div', 'my-life-track');
    const bar = el('div', 'my-life-bar');
    bar.style.width = `${Math.min(left / LISTING_DAYS, 1) * 100}%`;
    track.append(bar);
    life.append(track, el('span', null, left === 0 ? 'Expires today' : `${left} day${left === 1 ? '' : 's'} left`));

    const actions = el('div', 'my-actions');
    actions.append(...ownerButtons(listing, row));
    if (promotionsLeft > 0 && !listing.promotedUntil) actions.append(promoteButton(listing, row));
    row.append(skinPicture(listing, 'my-show'), info, actions, life);
    return row;
}

// Cards come in one after the other, quickly
function dealCards(cards) {
    cards.forEach((card, i) => card.style.setProperty('--deal', Math.min(i, 14)));
    return cards;
}

// Grey placeholders, so the page doesn't jump when the listings arrive
function placeholderCards(count) {
    return Array.from({ length: count }, () => {
        const card = el('div', 'card-placeholder');
        card.setAttribute('aria-hidden', 'true');
        return card;
    });
}

const LISTINGS_PAGE_SIZE = 100; // matches the server
let currentPage = 0;
let failedLoads = 0;         // in a row; after a few, the page stops asking by itself
let shownListings = [];      // what the Browse tab shows, in order
const cardsById = new Map(); // listing id -> { card, content }

const cardOf = id => cardsById.get(id)?.card;

// The cards for these listings. A card that was already made for the same content is used again,
// so its picture doesn't have to load twice.
function cardsFor(listings) {
    const currentUser = getSavedUser();
    return listings.map(listing => {
        const content = JSON.stringify(listing);
        const known = cardsById.get(listing.id);
        if (known?.content === content) return known.card;
        const card = createListingCard(listing, currentUser);
        cardsById.set(listing.id, { card, content });
        return card;
    });
}

// Puts these cards in the grid. Cards that stay glide to their new place, cards that no longer
// match fade away, and new ones are dealt.
const GLIDE = { duration: 450, easing: 'cubic-bezier(0.3, 0, 0.1, 1)', id: 'glide' };
function glideCards(grid, cards) {
    const old = [...grid.querySelectorAll('.listing-card:not(.leaving)')];
    const heldBy = old.findIndex(card => card.contains(document.activeElement)); // the card the keyboard is on
    const held = heldBy < 0 ? null : document.activeElement;
    const moving = !reducedMotion.matches && !document.hidden && grid.offsetWidth > 0;
    // Only what is on the screen, or close to it, has to move
    const near = box => box.bottom > -200 && box.top < window.innerHeight + 200;
    const before = new Map(moving ? old.map(card => [card, card.getBoundingClientRect()]) : []);
    const gridBox = grid.getBoundingClientRect();
    const staying = new Set(cards);
    const leaving = [...before].filter(([card, box]) => !staying.has(card) && near(box)).map(([card, box]) => {
        const ghost = card.cloneNode(true);
        ghost.classList.add('leaving');
        ghost.inert = true;
        Object.assign(ghost.style, { left: `${box.left - gridBox.left}px`, top: `${box.top - gridBox.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        return ghost;
    });

    for (const card of old) card.getAnimations().filter(a => a.id === 'glide').forEach(a => a.cancel());
    for (const card of cards) card.classList.toggle('settled', old.includes(card));
    dealCards(cards.filter(card => !old.includes(card)));
    grid.replaceChildren(...cards, ...leaving);
    // Without its card, the keyboard goes to the one that is in that place now
    if (held) (held.isConnected ? held : cards[Math.min(heldBy, cards.length - 1)]?.querySelector('.card-open'))?.focus({ preventScroll: true });

    for (const ghost of leaving) {
        ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.92)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
            .finished.finally(() => ghost.remove());
    }
    const places = cards.filter(card => before.has(card)).map(card => [card, before.get(card), card.getBoundingClientRect()]);
    for (const [card, from, to] of places) {
        const x = from.left - to.left;
        // A card from far down the page comes in from just outside the screen
        const y = Math.max(-window.innerHeight, Math.min(window.innerHeight, from.top - to.top));
        if ((Math.abs(x) < 1 && Math.abs(y) < 1) || !(near(from) || near(to))) continue;
        card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], GLIDE);
    }
}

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

// Price boxes with something in them that can't be used, such as -1. An unfinished number has an empty value.
const unusablePrices = () => ['minPrice', 'maxPrice'].map(id => document.getElementById(id))
    .filter(({ validity }) => validity.badInput || validity.rangeUnderflow || validity.rangeOverflow);

// The rarity buttons and the number on the Filters button follow the current filters
function showFilterState() {
    const unusable = unusablePrices();
    for (const id of ['minPrice', 'maxPrice']) {
        const input = document.getElementById(id);
        input.setAttribute('aria-invalid', String(unusable.includes(input)));
    }
    const rarity = document.getElementById('rarityFilter').value;
    document.querySelectorAll('.chip').forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.rarity === rarity)));
    const folded = ['conditionFilter', 'payFilter', 'minPrice', 'maxPrice', 'ageFilter', 'discountFilter']
        .map(id => document.getElementById(id))
        .filter(control => control.value.trim() && !unusable.includes(control)).length;
    document.getElementById('filtersBtn').textContent = folded > 0 ? `Filters (${folded})` : 'Filters';
}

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
        .filter(l => isSkinPicture(l.imageUrl))
        .sort((a, b) => (b.steamPriceCents || 0) - (a.steamPriceCents || 0))
        .slice(0, 3);
    if (best.length < 3) return;
    box.replaceChildren(...best.map(l => {
        const tile = el('div', `gate-skin rarity-${RARITY_CLASSES[l.rarity] || 'common'}`);
        if (/^#[0-9a-f]{6}$/i.test(l.rarityColor || '')) tile.style.setProperty('--rarity-color', l.rarityColor);
        tile.append(skinImage(l.imageUrl, l.imageLargeUrl));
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
    const unusable = unusablePrices();
    for (const [name, id] of Object.entries(FILTER_CONTROLS)) {
        const control = document.getElementById(id);
        const value = control.value.trim();
        if (value && !unusable.includes(control)) params.set(name, value);
    }
    const filtered = Object.keys(FILTER_CONTROLS).some(name => params.has(name));
    document.getElementById('clearFiltersBtn').hidden = !filtered && unusable.length === 0;
    showFilterState();

    // Ignore older responses if the user keeps typing
    const requestId = ++latestRequestId;
    const pressed = document.activeElement === loadMoreBtn;
    if (append) {
        loadMoreBtn.disabled = true;
    } else {
        status.textContent = 'Loading listings. If the server was asleep, this can take up to a minute.';
        document.getElementById('listingsDown').hidden = true;
        if (grid.children.length === 0) grid.replaceChildren(...placeholderCards(8));
        else if (shownListings.length > 0) grid.classList.add('waiting');
    }

    try {
        const listings = await apiRequest(`/api/listings?${params}`);
        if (requestId !== latestRequestId) return;

        failedLoads = 0;
        fillGateCase(listings);
        if (append) {
            // A listing can move to the next page while the visitor is looking at this one
            const known = new Set(shownListings.map(l => l.id));
            const added = listings.filter(l => !known.has(l.id));
            grid.append(...dealCards(cardsFor(added)));
            // Unless the visitor went on to something else, such as the search box
            if (pressed && added.length > 0 && [document.body, loadMoreBtn].includes(document.activeElement)) cardOf(added[0].id).querySelector('.card-open').focus({ preventScroll: true });
            shownListings = [...shownListings, ...added];
        } else {
            glideCards(grid, cardsFor(listings));
            shownListings = listings;
        }
        currentPage = page;
        const shownCount = shownListings.length;
        const more = listings.length === LISTINGS_PAGE_SIZE;
        loadMoreBtn.hidden = !more;
        document.getElementById('listingsEmpty').hidden = shownCount > 0 || filtered;
        document.getElementById('wantedHint').hidden = shownCount > 0 || !params.has('search');
        document.getElementById('wantedHintLink').href = `wanted.html?skin=${encodeURIComponent(params.get('search') || '')}`;
        status.textContent = shownCount === 0
            ? (filtered ? 'No listings match. Try fewer filters.' : '')
            : `${shownCount}${more ? '+' : ''} listing${shownCount === 1 ? '' : 's'}`;
        if (params.has('minDiscount')) status.textContent += (shownCount === 0 ? '' : '.') + ' Skins without a known Steam price are left out.';
        if (unusable.length > 0) status.textContent += `${/[^.]$/.test(status.textContent) ? '.' : ''} The price filter works from $0.01 to $5,000, so ${unusable.length === 1 ? 'one amount is' : 'both amounts are'} ignored.`;
    } catch (err) {
        if (requestId !== latestRequestId) return;
        if (append) {
            showToast(err.message);
        } else {
            // Cards from before would not match the filters that are set now
            status.textContent = err.message;
            shownListings = [];
            grid.replaceChildren();
            loadMoreBtn.hidden = true;
            document.getElementById('listingsEmpty').hidden = true;
            document.getElementById('wantedHint').hidden = true;
            document.getElementById('listingsDown').hidden = false;
            // Besides the button, the page tries again by itself, unless something else was loaded since
            if ((err.status === 0 || err.status >= 500) && failedLoads < RETRY_WAITS_MS.length) {
                setTimeout(() => {
                    if (requestId !== latestRequestId) return;
                    loadListings();
                    if (!refinedCents) loadMetalRate();
                }, RETRY_WAITS_MS[failedLoads++]);
            }
        }
    } finally {
        loadMoreBtn.disabled = false;
        if (requestId === latestRequestId) grid.classList.remove('waiting');
    }
}

// Tells the "List skins" tab that the seller's listings changed
function announceListingsChange() {
    myListingsLoaded = false;
    document.dispatchEvent(new Event('mylistingschange'));
}

// Returns whether the report arrived
async function reportListing(listingId, reason) {
    try {
        const data = await apiRequest(`/api/listings/${encodeURIComponent(listingId)}/report`, {
            method: 'POST',
            body: JSON.stringify({ reason: reason.trim().slice(0, 500) })
        });
        showToast(data.message || 'Report received.');
        return true;
    } catch (err) {
        showToast(err.message);
        return false;
    }
}

// --- MARKET TABS ---
// No section may have the same id as its tab's #hash: the browser would scroll down to it
// when the page opens. So the section is looked up through the tab button instead.
const TABS = ['browse', 'sell', 'mine'];
const tabSection = tab => document.getElementById(document.getElementById(`tab-${tab}`).getAttribute('aria-controls'));
let myListingsLoaded = false;
let myListingsRequest = 0; // only the newest answer counts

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
    if (tab === 'sell') openSellTab();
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
        document.getElementById('mineTop').hidden = true;
        document.getElementById('minePromotions').hidden = true;
        grid.replaceChildren();
        return;
    }
    status.textContent = 'Fetching your listings…';
    const request = ++myListingsRequest;
    const slow = setTimeout(() => { if (request === myListingsRequest) status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    // Asked again every time, because the admin can give a promotion while this page is open
    const load = async () => (request !== myListingsRequest ? null
        : Promise.all([apiRequest('/api/listings/mine'), apiRequest('/api/me').catch(() => null)]).finally(() => clearTimeout(slow)));
    const answers = await keepTrying(load, (err, again) => { if (request === myListingsRequest) status.textContent = failText(err, again); });
    if (!answers || request !== myListingsRequest) return;
    const [listings, me] = answers;
    myListingsLoaded = true;
    myListings = listings;
    promotionsLeft = me?.promotions || 0;
    maxListings = me?.maxListings || null;
    const giveBack = holdFocus(document.getElementById('mylistings'));
    renderPromotions();
    renderMyTiles();
    renderMyRows();
    const removeAllBox = document.getElementById('removeAllBox');
    removeAllBox.hidden = listings.length === 0;
    removeAllBox.querySelector('.inline-panel')?.remove(); // its numbers may be out of date
    document.getElementById('mineTop').hidden = listings.length === 0;
    document.getElementById('mineEmpty').hidden = listings.length > 0;
    if (listings.length === 0) giveBack(document.getElementById('mineEmptyBtn'));
}

// What a seller does with a listing is sent once, however often the button is pressed while the
// server is still busy with it. `what` is a listing's id, or "all".
const changing = new Set();
async function changeListing(what, send) {
    if (changing.has(what)) {
        showToast('Still working on it. If the server was asleep, this can take up to a minute.');
        return;
    }
    changing.add(what);
    const slow = setTimeout(showToast, SERVER_SLOW_MS, SERVER_WAKING);
    try {
        return await send();
    } catch (err) {
        showToast(err.message);
        // Somebody else, or another tab, was faster: show how things are now
        if (err.status === 404 || err.status === 409) refreshListings();
    } finally {
        clearTimeout(slow);
        changing.delete(what);
    }
}

function refreshListings() {
    loadListings();
    announceListingsChange();
    if (!document.getElementById('mylistings').hidden) loadMyListings();
}

// `of` lets the server notice when the same sale arrives twice
function markSold(listing, quantity) {
    return changeListing(listing.id, async () => {
        const data = await apiRequest(`/api/listings/${encodeURIComponent(listing.id)}/sold`, {
            method: 'POST',
            body: JSON.stringify({ quantity, of: listing.quantity || 1 })
        });
        showToast(data.message);
        refreshListings();
    });
}

let myListings = [];
let promotionsLeft = 0; // given by the admin, or won on the welcome wheel
let maxListings = null; // how many listings this player can have

function renderPromotions() {
    const line = document.getElementById('minePromotions');
    line.hidden = promotionsLeft === 0;
    line.textContent = `You have ${promotionsLeft} promotion${promotionsLeft === 1 ? '' : 's'}. `
        + (myListings.length === 0 ? 'List a skin first, then promote it here.'
            : myListings.every(l => l.promotedUntil) ? 'All your listings are promoted already, so you can save it for later.'
            : `Press “Promote” on a listing, and it comes first on the market for ${PROMOTION_DAYS} days.`);
}

async function promoteListing(listing) {
    await changeListing(listing.id, async () => {
        const data = await apiRequest(`/api/listings/${encodeURIComponent(listing.id)}/promote`, { method: 'POST' });
        showToast(data.message);
        loadListings();
    });
    loadMyListings(); // not awaited: the form closes now, however long this takes
}

function renderMyTiles() {
    if (myListings.length === 0) return;
    const copies = myListings.reduce((sum, l) => sum + (l.quantity || 1), 0);
    const asking = myListings.reduce((sum, l) => sum + l.priceCents * (l.quantity || 1), 0);
    const first = Math.min(...myListings.map(daysLeft));
    const tile = (label, value) => {
        const box = el('div', 'stat-tile');
        box.append(el('p', 'stat-label', label), el('p', 'stat-value', value));
        return box;
    };
    document.getElementById('mineTiles').replaceChildren(
        // Admins have no limit; the server then sends a huge number
        tile('Active listings', myListings.length.toLocaleString('en-US')
            + (maxListings && maxListings < 1e6 ? ` of ${maxListings.toLocaleString('en-US')}` : '')),
        tile('Copies on the market', copies.toLocaleString('en-US')),
        tile('Asking in total, about', metalValueText(asking).replace('about ', '')), // cheap metal needs a third decimal
        tile('First one expires', first === 0 ? 'Today' : `In ${first} day${first === 1 ? '' : 's'}`)
    );
}

// Shows the listings whose name or note contains what was typed
function renderMyRows() {
    const filter = document.getElementById('mineFilter');
    filter.hidden = myListings.length <= 6;
    if (filter.hidden) filter.value = '';
    const term = filter.value.trim().toLowerCase();
    const shown = myListings.filter(l => `${l.itemName} ${l.condition || ''} ${l.note || ''}`.toLowerCase().includes(term));
    const grid = document.getElementById('myListingsGrid');
    // The rows are made anew: the keyboard stays on the same button in the same place
    const heldBy = [...grid.children].findIndex(row => row.contains(document.activeElement));
    const held = document.activeElement?.classList.contains('btn-remove') ? '.btn-remove' : '.btn-trade-offer';
    grid.replaceChildren(...dealCards(shown.map(createMyRow)));
    if (heldBy >= 0) grid.children[Math.min(heldBy, shown.length - 1)]?.querySelector(held).focus({ preventScroll: true });
    document.getElementById('myListingsStatus').textContent = myListings.length === 0 ? 'You have nothing listed right now.'
        : term === '' ? '' : `${shown.length} of ${myListings.length} listings`;
}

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
            sendRemoval('all', '/api/listings/mine');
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
    return sendRemoval(listingId, `/api/listings/${encodeURIComponent(listingId)}`);
}

function sendRemoval(what, path) {
    return changeListing(what, async () => {
        const data = await apiRequest(path, { method: 'DELETE' });
        showToast(data.message || 'Listing removed.');
        refreshListings();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    showLoginGates();
    initSellTab();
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
    // Press "/" anywhere on the Browse tab to jump into the search box
    document.addEventListener('keydown', e => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.getElementById('skinView').open) return;
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA')) return;
        if (document.getElementById('listings').hidden) return;
        e.preventDefault();
        document.getElementById('searchInput').focus();
    });
    for (const id of ['sortSelect', 'conditionFilter', 'payFilter', 'ageFilter', 'discountFilter']) {
        document.getElementById(id).addEventListener('change', () => loadListings());
    }
    document.getElementById('clearFiltersBtn').addEventListener('click', clearFilters);
    document.getElementById('retryListingsBtn').addEventListener('click', () => {
        loadListings();
        document.getElementById('searchInput').focus({ preventScroll: true }); // the button is gone now
        if (!refinedCents) loadMetalRate();
    });
    const filtersBtn = document.getElementById('filtersBtn');
    filtersBtn.addEventListener('click', () => {
        const panel = document.getElementById('filterPanel');
        panel.hidden = !panel.hidden;
        filtersBtn.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.querySelectorAll('.chip').forEach(chip => chip.addEventListener('click', () => {
        document.getElementById('rarityFilter').value = chip.dataset.rarity;
        loadListings();
    }));
    document.getElementById('mineFilter').addEventListener('input', renderMyRows);
    for (const id of ['listMoreBtn', 'mineEmptyBtn']) {
        document.getElementById(id).addEventListener('click', () => {
            switchTab('sell');
            document.getElementById('tab-sell').focus();
        });
    }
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
    // A link like market.html?search=Gold%20Vein, for example from a skin's own page
    const wanted = new URLSearchParams(window.location.search).get('search');
    if (wanted) document.getElementById('searchInput').value = wanted.slice(0, 60);
    const tabs = document.querySelector('.market-tabs');
    const firstTab = initialTab();
    switchTab(firstTab);
    // On a phone, the forms would open far below the first screen
    if (firstTab !== 'browse' && window.matchMedia('(max-width: 640px)').matches) tabs.scrollIntoView({ behavior: 'instant' });
    // The Market list in the menu links to a tab, also when this page is already open
    window.addEventListener('hashchange', () => {
        const tab = window.location.hash.replace('#', '');
        if (!TABS.includes(tab)) return;
        switchTab(tab);
        tabs.scrollIntoView();
    });
    // The same entry again doesn't change the address, but the visitor still wants to go there
    document.getElementById('navLinks').addEventListener('click', event => {
        const hash = event.target.closest('a[href^="market.html#"]')?.hash;
        if (hash && hash === window.location.hash) tabs.scrollIntoView();
    });
    loadListings();
    loadMetalRate();
    setInterval(() => { if (!document.hidden) loadMetalRate(); }, METAL_RATE_REFRESH_MS);
});
