// --- THE LARGE VIEW OF ONE SKIN (market page) ---
// Opens when a card on the Browse tab is clicked. Arrow keys, the two buttons and swipes go to the
// next skin; Escape, the cross, a click next to the frame and the Back button of a phone close it.
// Uses el, newCard, skinPicture, skinHeading, priceBlock, sellerLink, tradeButton, reportButton,
// ownerButtons, daysLeft, promotedText, timeAgo, cardOf, shownListings, loadListings and reducedMotion from
// market.js, which calls openSkinView.

const SWIPE_DISTANCE = 60; // pixels a finger has to move before the next skin comes
const view = id => document.getElementById(id);
let viewedId = null;

const viewIndex = () => shownListings.findIndex(l => l.id === viewedId);

function viewFact(name, value) {
    const row = el('div');
    const dd = el('dd', null, typeof value === 'string' ? value : undefined);
    if (typeof value !== 'string') dd.append(value);
    row.append(el('dt', null, name), dd);
    return row;
}

// SKIN_PAGES comes from skins/list.js. New skins get their page within a week.
function skinPageLink(name) {
    const link = el('a', null, 'In every condition');
    link.href = `skins/${SKIN_PAGES[name]}.html`;
    return link;
}

function renderSkinView(listing) {
    const user = getSavedUser();
    const frame = view('viewFrame');
    // The colour of the skin lights the room
    const painted = newCard('view-frame', listing);
    frame.className = painted.className;
    frame.style.cssText = '';
    const colour = painted.style.getPropertyValue('--rarity-color');
    if (colour) frame.style.setProperty('--rarity-color', colour);

    const picture = skinPicture(listing, 'view-picture').firstElementChild;
    picture?.setAttribute('loading', 'eager');
    view('viewShow').replaceChildren(...(picture ? [picture] : []), ...cardTags(listing));

    const facts = el('dl', 'view-facts');
    const left = daysLeft(listing);
    facts.append(...[
        listing.condition && viewFact('Condition', listing.condition),
        listing.rarity && viewFact('Rarity', listing.rarity),
        listing.statBoost && viewFact('Stat Boost', 'Yes'),
        viewFact('Copies', String(listing.quantity || 1)),
        viewFact('Seller', sellerLink(listing, user)),
        viewFact('Listed', timeAgo(listing.createdAt)),
        listing.promotedUntil && viewFact('Promoted', promotedText(listing)),
        viewFact('Listing ends', left === 0 ? 'Today' : `In ${left} day${left === 1 ? '' : 's'}`),
        typeof SKIN_PAGES === 'object' && Object.hasOwn(SKIN_PAGES, listing.itemName) && viewFact('Steam prices', skinPageLink(listing.itemName))
    ].filter(Boolean));

    const heading = skinHeading(listing);
    heading.id = 'viewTitle';
    const actions = el('div', 'listing-actions');
    if (isMine(listing, user)) {
        actions.append(...ownerButtons(listing, actions));
    } else {
        const trade = tradeButton(listing);
        if (trade) {
            const pay = el('a', 'btn-import', 'Pay with my skins');
            pay.href = `offer.html?listing=${encodeURIComponent(listing.id)}`;
            actions.append(trade, pay, el('p', 'form-help', 'Read every item in a trade offer before you accept it.'));
        }
    }
    const report = el('div', 'listing-actions view-report');
    if (!isMine(listing, user)) report.append(reportButton(listing, report, 'btn-report', 'Report this listing'));
    const text = view('viewText');
    text.replaceChildren(heading, priceBlock(listing, true), ...(listing.note ? [el('p', 'listing-note', listing.note)] : []), actions, facts, report);
    text.scrollTop = 0;

    const more = !document.getElementById('loadMoreBtn').hidden;
    // Read out when the skin changes, so the name belongs to it
    view('viewCount').replaceChildren(`${viewIndex() + 1} of ${shownListings.length}${more ? '+' : ''}`, el('span', 'sr-only', `, ${listing.itemName}`));
    // The neighbours are fetched early, so the next step shows its picture at once
    for (const step of [1, -1]) {
        const near = shownListings.at((viewIndex() + step) % shownListings.length);
        if (near && near.id !== listing.id) skinImage(near.imageUrl, near.imageLargeUrl)?.setAttribute('loading', 'eager');
    }
}

function openSkinView(listing) {
    const dialog = view('skinView');
    if (dialog.open) return;
    viewedId = listing.id;
    renderSkinView(listing);
    dialog.showModal();
    // Messages have to be inside the open view, or they would be hidden behind it
    dialog.append(document.getElementById('toast'));
    // The Back button of a phone closes the view instead of leaving the market. The page must not
    // jump back to its old place then, because the visitor may have moved on to another skin.
    history.scrollRestoration = 'manual';
    history.pushState({ skinView: true }, '');

    const from = cardOf(listing.id)?.getBoundingClientRect();
    const to = view('viewFrame').getBoundingClientRect();
    if (!from || reducedMotion.matches) return;
    // The card grows into the view, like the rooms on the plan grow into their pages
    view('viewFrame').animate([
        { opacity: 0.2, transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width}, ${from.height / to.height})` },
        { opacity: 1, transform: 'none' }
    ], { duration: 320, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' });
}

function skinViewClosed() {
    document.body.append(document.getElementById('toast'));
    if (history.state?.skinView) history.back();
    const opener = cardOf(viewedId)?.querySelector('.card-open');
    opener?.focus({ preventScroll: true });
    opener?.closest('.listing-card').scrollIntoView({ block: 'nearest', behavior: 'instant' });
    viewedId = null;
}

let stepping = false;
async function stepSkinView(direction) {
    if (stepping || shownListings.length < 2) return;
    stepping = true;
    try {
        let next = viewIndex() + direction;
        // After the last one that is loaded, fetch the next page; after the very last one, start over
        if (next >= shownListings.length && !document.getElementById('loadMoreBtn').hidden) await loadListings(true);
        if (!view('skinView').open) return;
        next = (next + shownListings.length) % shownListings.length;
        viewedId = shownListings[next].id;
        renderSkinView(shownListings[next]);
        if (reducedMotion.matches) return;
        view('viewShow').querySelector('.listing-img')?.animate([{ opacity: 0, transform: `translateX(${direction * 90}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
        view('viewText').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
    } finally {
        stepping = false;
    }
}

// --- SWIPES ---
// Zoomed in with two fingers, a finger moves the picture around instead of going to the next skin
const zoomedIn = () => window.visualViewport?.scale > 1;
function initSwipes(frame) {
    let start = null;
    let dragging = false;
    const picture = () => view('viewShow').querySelector('.listing-img');
    const drop = distance => {
        const img = picture();
        if (img) img.style.transform = '';
        if (dragging && Math.abs(distance) > SWIPE_DISTANCE) stepSkinView(distance < 0 ? 1 : -1);
        start = null;
        dragging = false;
    };
    frame.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('input') || zoomedIn()) return;
        start = { x: event.clientX, y: event.clientY };
    });
    frame.addEventListener('pointermove', event => {
        if (!start) return;
        const x = event.clientX - start.x;
        if (!dragging && Math.abs(x) > 12 && Math.abs(x) > Math.abs(event.clientY - start.y)) dragging = true;
        const img = dragging && picture();
        if (img) img.style.transform = `translateX(${x * 0.6}px)`;
    });
    frame.addEventListener('pointerup', event => { if (start) drop(event.clientX - start.x); });
    frame.addEventListener('pointercancel', () => drop(0)); // the browser took over to scroll
}

// The picture turns a little towards the mouse
function initTilt(show) {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || reducedMotion.matches) return;
    const turn = value => {
        const img = show.querySelector('.listing-img');
        if (img) img.style.transform = value;
    };
    show.addEventListener('pointermove', event => {
        const box = show.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        turn(`rotateY(${(x * 16).toFixed(1)}deg) rotateX(${(-y * 12).toFixed(1)}deg)`);
    });
    show.addEventListener('pointerleave', () => turn(''));
}

document.addEventListener('DOMContentLoaded', () => {
    const dialog = view('skinView');
    const shut = () => { if (dialog.open) dialog.close(); };
    dialog.addEventListener('close', skinViewClosed);
    dialog.addEventListener('click', event => { if (event.target === dialog) shut(); });
    view('viewClose').addEventListener('click', shut);
    view('viewBack').addEventListener('click', () => stepSkinView(-1));
    view('viewNext').addEventListener('click', () => stepSkinView(1));
    dialog.addEventListener('keydown', event => {
        if (event.target.matches('input') || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'ArrowRight') stepSkinView(1);
        else if (event.key === 'ArrowLeft') stepSkinView(-1);
        else return;
        event.preventDefault();
    });
    window.addEventListener('popstate', () => {
        shut();
        history.scrollRestoration = 'auto';
    });
    document.addEventListener('mylistingschange', shut); // sold or removed: the skin is no longer there
    window.visualViewport?.addEventListener('resize', () => view('viewFrame').classList.toggle('zoomed', zoomedIn()));
    initSwipes(view('viewFrame'));
    initTilt(view('viewShow'));
});
