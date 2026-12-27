// --- HOME PAGE ---
// The floor plan (live rooms, doors, the torch) and, below it, two sections to try things out in.
// Uses apiRequest, keepTrying, withoutEmptyRound, fillVault, skinImage and isSkinPicture from main.js.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const canPoint = window.matchMedia('(hover: hover) and (pointer: fine)');
const home = id => document.getElementById(id);

// Shows a "waking up" line if the free server has not answered yet
async function fillRoom(id, path, render) {
    const line = document.getElementById(id);
    const slow = setTimeout(() => { line.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    const data = await keepTrying(() => apiRequest(path).finally(() => clearTimeout(slow)), (err, again) => {
        line.textContent = failText(err, again);
    });
    if (data) render(line, data);
}

// The vault shows what can be won: it is open while the mouse points at the room (or the
// keyboard is on it) and shut otherwise. Touch screens can't point, so there it opens once
// it is on screen and stays open.
function openHomeVault(giveaway) {
    const vault = document.getElementById('homeVault');
    if (!vault) return;
    fillVault(vault.querySelector('.vault-inside'), giveaway);
    const room = vault.closest('.room');
    room.classList.add('running');

    if (canPoint.matches) {
        const update = () => vault.classList.toggle('open', room.matches(':hover, :focus-visible'));
        for (const change of ['mouseenter', 'mouseleave', 'focus', 'blur']) room.addEventListener(change, update);
        update(); // the mouse may already be there when the answer arrives
        return;
    }
    new IntersectionObserver((entries, observer) => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        setTimeout(() => vault.classList.add('open'), 400);
    }, { threshold: 0.6 }).observe(vault);
}

function renderGiveawayRoom(line, answer) {
    const data = withoutEmptyRound(answer);
    if (data.active === false) {
        line.textContent = 'No round running right now. The next one will show up here.';
        return;
    }
    const parts = [data.prizeName];
    const prizeCount = (data.prizes || []).reduce((sum, p) => sum + (p.quantity || 1), 0);
    if (prizeCount > 1) parts.push(`${prizeCount} prizes`);
    if (data.totalEntries > 0) parts.push(`${data.totalEntries} entered`);
    const left = data.endsAt ? new Date(data.endsAt).getTime() - Date.now() : null;
    if (left !== null) {
        const days = Math.floor(left / 86400000);
        const hours = Math.floor(left / 3600000);
        parts.push(left <= 0 ? 'round ended'
            : days > 0 ? `${days} day${days === 1 ? '' : 's'} left`
            : hours > 0 ? `${hours} hour${hours === 1 ? '' : 's'} left`
            : 'ends within the hour');
    }
    if (left === null || left > 0) openHomeVault(data);
    line.textContent = parts.join(', ');
    line.classList.add('live');
}

function renderMarketRoom(line, listings) {
    if (listings.length === 0) {
        line.textContent = 'Nothing listed right now. Put the first skin on the table.';
        return;
    }
    // One listing can hold many copies. The server sends at most 100 listings, so with more
    // than that the copies can't be added up here.
    const copies = listings.reduce((sum, l) => sum + (l.quantity || 1), 0);
    line.textContent = listings.length >= 100
        ? '100+ listings up for trade'
        : `${copies.toLocaleString('en-US')} skin${copies === 1 ? '' : 's'} up for trade`;
    line.classList.add('live');

    marketSkins = listings.filter(l => isSkinPicture(l.imageUrl));
    showThumbs();
}

// --- THE SKINS IN THE MARKET ROOM ---
// Six skins that are up for trade right now. Every few seconds one of them makes way for the next.
const THUMBS = 6;
const THUMB_CHANGE_MS = 2600;
let marketSkins = []; // the listings with a picture, newest first

function paintRarity(node, listing) {
    if (/^#[0-9a-f]{6}$/i.test(listing.rarityColor || '')) node.style.setProperty('--rarity-color', listing.rarityColor);
}

// The skins in the market room are small, those in the safe and on the cards are not
const THUMB_SIZE = '256x128';
function thumbImage(listing, size) {
    const img = skinImage(listing.imageUrl, listing.imageLargeUrl, size);
    img.loading = 'eager'; // loaded before it is shown, so it never pops in half-drawn
    return img;
}

function showThumbs() {
    // The same skin can be listed by several players: show each picture once
    const skins = marketSkins.filter((l, i, all) => all.findIndex(other => other.imageUrl === l.imageUrl) === i);
    if (skins.length === 0) return;
    const box = home('roomThumbs');
    box.replaceChildren(...skins.slice(0, THUMBS).map(listing => {
        const thumb = document.createElement('div');
        thumb.className = 'thumb';
        paintRarity(thumb, listing);
        thumb.append(thumbImage(listing, THUMB_SIZE));
        return thumb;
    }));
    box.hidden = false;
    box.parentElement.querySelector('.drawing').setAttribute('hidden', '');
    if (skins.length > THUMBS && !reducedMotion.matches) keepThumbsMoving(box, skins);
}

function keepThumbsMoving(box, skins) {
    const room = box.closest('.room');
    let next = THUMBS;
    let place = -1;
    let onScreen = false;
    let timer = null;

    const change = async () => {
        // Hold still while somebody looks at the room more closely
        if (room.matches(':hover, :focus-visible')) return;
        const places = [...box.children].filter(thumb => thumb.offsetWidth > 0); // phones show four
        place = (place + (places.length > 4 ? 4 : 3)) % places.length;           // jumps around, so it never looks like a queue
        const thumb = places[place];
        const listing = skins[next];
        next = (next + 1) % skins.length;
        const img = thumbImage(listing, THUMB_SIZE);
        try { await img.decode(); } catch { return; } // no picture: keep the old one
        const old = thumb.firstElementChild;
        thumb.append(img);
        paintRarity(thumb, listing);
        img.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
        old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-26px)' }], { duration: 350, easing: 'ease-in', fill: 'forwards' })
            .finished.finally(() => old.remove());
    };
    const update = () => {
        clearInterval(timer);
        timer = onScreen && !document.hidden ? setInterval(change, THUMB_CHANGE_MS) : null;
    };
    document.addEventListener('visibilitychange', update);
    new IntersectionObserver(entries => {
        onScreen = entries.at(-1).isIntersecting;
        update();
    }).observe(box);
}

// --- THE DOORS ---
// With a mouse or a keyboard, the stylesheet opens them. Touch screens can't point at a room, so
// there a door opens as soon as it is well in view, and shuts again when it leaves.
function initDoors() {
    if (canPoint.matches) return;
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) entry.target.classList.toggle('open', entry.isIntersecting);
    }, { rootMargin: '-8% 0px -28%' });
    document.querySelectorAll('.swing').forEach(door => observer.observe(door));
}

// --- THE TORCH ---
// Follows the mouse, or a finger, over the floor of the main room. Otherwise it lies still.
function initTorch() {
    const hall = document.querySelector('.room-hall');
    const torch = home('torch');
    const floor = home('torchFloor');
    const rest = () => ({ x: hall.clientWidth * 0.8, y: hall.clientHeight * 0.42 });
    let at = rest();
    let to = at;
    let held = false;
    let frame = 0;

    const place = () => {
        torch.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
        floor.style.transform = `translate3d(${-at.x}px, ${-at.y}px, 0)`;
    };
    const step = () => {
        at = { x: at.x + (to.x - at.x) * 0.16, y: at.y + (to.y - at.y) * 0.16 };
        const there = Math.hypot(to.x - at.x, to.y - at.y) < 0.4;
        if (there) at = to;
        place();
        frame = there ? 0 : requestAnimationFrame(step);
    };
    const aim = (point, on) => {
        to = point;
        held = on;
        torch.classList.toggle('on', on);
        if (!frame) frame = requestAnimationFrame(step);
    };
    new ResizeObserver(() => {
        floor.style.width = `${hall.clientWidth}px`;
        floor.style.height = `${hall.clientHeight}px`;
        if (!held) at = to = rest();
        place();
    }).observe(hall);
    if (reducedMotion.matches) return;

    const follow = event => {
        const box = hall.getBoundingClientRect();
        aim({ x: event.clientX - box.left, y: event.clientY - box.top }, true);
    };
    hall.addEventListener('pointermove', follow, { passive: true });
    hall.addEventListener('pointerdown', follow, { passive: true });
    for (const away of ['pointerleave', 'pointercancel']) hall.addEventListener(away, () => aim(rest(), false));
}

// --- HOW SKINS WORK ---
// Four subjects, one at a time. Without this script all four are simply shown below each other.
function initExplorer() {
    const tabs = [...home('explorerTabs').children];
    const room = tab => home(tab.getAttribute('aria-controls'));
    const show = (chosen, walkIn) => {
        for (const tab of tabs) {
            const selected = tab === chosen;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
            room(tab).hidden = !selected;
            room(tab).classList.toggle('enter', selected && walkIn);
        }
    };
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => show(tab, true));
        tab.addEventListener('keydown', event => {
            const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
            if (to === undefined) return;
            event.preventDefault();
            const next = tabs[(to + tabs.length) % tabs.length];
            show(next, true);
            next.focus();
        });
    });
    show(tabs[0], false);
    initSafe();
    initCards();
    initWear();
    initScale();
}

const randomSkin = () => marketSkins[Math.floor(Math.random() * marketSkins.length)];

// Puts a skin from the market in the safe or on a card. Without the server, the drawing stays.
function showSkinIn(box, listing) {
    if (!listing) return;
    box.replaceChildren(thumbImage(listing));
    paintRarity(box, listing);
}

function initSafe() {
    const safe = home('safe');
    safe.addEventListener('click', () => {
        const open = safe.getAttribute('aria-pressed') !== 'true';
        const listing = open ? randomSkin() : null;
        if (open) showSkinIn(home('safeInside'), listing);
        safe.setAttribute('aria-pressed', String(open));
        home('safeSays').textContent = !open ? 'Press the safe. No drill needed.'
            : listing ? `Open, just like that. This ${listing.itemName} is up for trade on the market.` : 'Open, just like that.';
    });
}

function initCards() {
    const cards = [...home('cards').children];
    const drawing = home('safeInside').querySelector('.drawing');
    const says = home('cardSays');
    const invitation = says.textContent;
    for (const card of cards) card.querySelector('.card-face').append(drawing.cloneNode(true));
    cards.forEach(card => card.addEventListener('click', () => {
        if (cards.some(c => c.classList.contains('picked'))) {
            for (const c of cards) c.classList.remove('picked', 'passed');
            says.textContent = invitation;
            return;
        }
        const listing = randomSkin();
        showSkinIn(card.querySelector('.card-face'), listing);
        for (const c of cards) c.classList.add(c === card ? 'picked' : 'passed');
        says.textContent = (listing ? `${listing.itemName}. This one is up for trade on the market. ` : 'In the game, your skin would be here. ')
            + 'Press any card to deal again.';
    }));
}

const CONDITIONS = [['Mint-Condition', 'the cleanest'], ['Lightly-Marked', ''], ['Broken-In', ''], ['Well-Used', ''], ['Battle-Worn', 'the most damaged']];
function initWear() {
    const slider = home('wear');
    slider.addEventListener('input', () => {
        const [name, note] = CONDITIONS[Number(slider.value)];
        home('wearPlate').dataset.wear = slider.value;
        home('wearName').textContent = name;
        home('wearNote').textContent = note || `step ${Number(slider.value) + 1} of ${CONDITIONS.length}`;
        slider.setAttribute('aria-valuetext', note ? `${name}, ${note}` : name);
    });
}

const WEIGHED = {
    weapon: ['Popular base-game weapon', 'Rarely used DLC weapon'],
    collection: ['Rare legacy collection', 'Other collections']
};
function initScale() {
    const chips = [...document.querySelectorAll('[data-weigh]')];
    const weigh = chosen => {
        for (const chip of chips) chip.setAttribute('aria-pressed', String(chip === chosen));
        const [heavy, light] = WEIGHED[chosen.dataset.weigh];
        home('scaleHeavy').textContent = heavy;
        home('scaleLight').textContent = light;
        const scale = document.querySelector('.scale');
        chosen.closest('.explorer-room').classList.remove('enter');
        scale.classList.remove('weigh');
        void scale.offsetWidth; // starts the swing again
        scale.classList.add('weigh');
    };
    for (const chip of chips) chip.addEventListener('click', () => weigh(chip));
}

// --- THE FEE CALCULATOR ---
// Steam adds 5% and the publisher adds 10% on top of what the seller gets, each rounded down but at
// least one cent (the rule from sell-cheap-payday-2-skins.html). All amounts are whole cents.
const STEAM_MINIMUM = 3; // nobody can sell for less
const BULK = 100;        // copies in the example below the result
const steamFee = kept => Math.max(1, Math.floor(kept / 20));
const publisherFee = kept => Math.max(1, Math.floor(kept / 10));

// The most a seller can keep when the buyer pays this much. A few prices can't be split exactly;
// the cent that is left over goes to Steam.
function splitPrice(paid) {
    let kept = Math.ceil(paid / 1.15) + 2;
    while (kept > 0 && kept + steamFee(kept) + publisherFee(kept) > paid) kept--;
    const publisher = publisherFee(kept);
    return { kept, publisher, steam: paid - kept - publisher };
}

const usd = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// Accepts 0.5 and 0,5. A comma only separates thousands in amounts like 1,500.
function readCents(text) {
    const clean = text.replace(/[\s$]/g, '');
    const plain = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(clean) ? clean.replace(/,/g, '') : clean.replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Math.round(Number(plain) * 100) : NaN;
}

// The slider runs from $0.03 to $100, with the cheap skins spread out the most
const SLIDER_TOP = 10000;
const sliderToCents = at => Math.round(STEAM_MINIMUM * (SLIDER_TOP / STEAM_MINIMUM) ** (at / 100));
const centsToSlider = cents => 100 * Math.log(Math.max(cents, STEAM_MINIMUM) / STEAM_MINIMUM) / Math.log(SLIDER_TOP / STEAM_MINIMUM);

function showFees(paid) {
    home('feePrice').style.width = `${Math.max(home('feePrice').value.length, 2)}ch`; // keeps the dollar sign next to the number
    const sellable = paid >= STEAM_MINIMUM;
    const { kept, steam, publisher } = sellable ? splitPrice(paid) : { kept: 0, steam: 0, publisher: 0 };
    home('feeKeep').textContent = sellable ? usd(kept) : '…';
    home('feeYou').textContent = usd(kept);
    home('feeSteam').textContent = usd(steam);
    home('feePublisher').textContent = usd(publisher);
    // The parts lie on top of each other, each one pushed out of view as far as its share is missing
    const push = share => `translateX(${((share - 1) * 100).toFixed(2)}%)`;
    home('feeYouPart').style.transform = push(sellable ? kept / paid : 0);
    home('feeSteamPart').style.transform = push(sellable ? (kept + steam) / paid : 0);
    home('feeSays').textContent = Number.isNaN(paid) ? 'Please type a price, such as 0.25.'
        : !sellable ? 'On Steam, $0.03 is the lowest price a buyer can pay.'
        : `${Math.round(100 * (paid - kept) / paid)}% goes to fees.`;
    // For cheap skins, one better skin loses less than a stack sold one by one
    const single = sellable ? splitPrice(paid * BULK).kept : 0;
    home('feeBulk').textContent = sellable && single > kept * BULK
        ? `Sell ${BULK} of these one by one and you keep ${usd(kept * BULK)}. Swap them for one skin worth ${usd(paid * BULK)}, sell that, and you keep ${usd(single)}.`
        : '';
    for (const chip of document.querySelectorAll('.fee-chips .chip')) chip.setAttribute('aria-pressed', String(Number(chip.dataset.cents) === paid));
}

function initFees() {
    const price = home('feePrice');
    const slider = home('feeSlider');
    const label = cents => slider.setAttribute('aria-valuetext', usd(cents));
    const set = cents => {
        price.value = (cents / 100).toFixed(2);
        label(cents);
        showFees(cents);
    };
    price.addEventListener('focus', () => price.select());
    price.addEventListener('input', () => {
        const cents = readCents(price.value);
        showFees(cents);
        if (cents >= STEAM_MINIMUM) {
            slider.value = centsToSlider(cents);
            label(cents);
        }
    });
    slider.addEventListener('input', () => set(sliderToCents(Number(slider.value))));
    for (const chip of document.querySelectorAll('.fee-chips .chip')) {
        chip.addEventListener('click', () => {
            const cents = Number(chip.dataset.cents);
            slider.value = centsToSlider(cents);
            set(cents);
        });
    }
    // A reloaded page can still have an old price in the box
    showFees(readCents(price.value));
    label(STEAM_MINIMUM);
}

document.addEventListener('DOMContentLoaded', () => {
    fillRoom('roomGiveaway', '/api/giveaway', renderGiveawayRoom);
    fillRoom('roomMarket', '/api/listings?sort=newest', renderMarketRoom);
    initDoors();
    initTorch();
    initExplorer();
    initFees();
});
