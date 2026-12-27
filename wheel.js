// --- THE WELCOME WHEEL ---
// Uses apiRequest, keepTrying, getSavedUser, loadMe, skinAddress, showToast, skinImage, isSkinPicture and tradeLinkProblem
// from main.js. The server decides what a spin wins; this page only turns the wheel to that prize.
// A prize is a skin, or an advantage: extra listings or promotions for the market.
//   Signed out     a sign-in button
//   No trade URL   the form for it, because the server only lets players spin who have one
//   Spin left      the wheel can be spun
//   Spin used      the prize that was won. For a skin, the trade URL it goes to; for an advantage,
//                  how to use it
//   Empty wheel    the spin stays unused until the admin adds prizes
//   Site admin     test spins that win nothing

const SVG = 'http://www.w3.org/2000/svg';
const WHEEL_SPIN_MS = 6000;    // as long as the turn in site.css (.wheel-disc)
const WHEEL_TURNS = 6;         // full turns before it stops
const WHEEL_WIDEST = 30;       // degrees; a prize with a larger share gets several fields
const WHEEL_RADIUS = 190;
const POINTER_PUSH = 26;       // degrees the pointer is knocked aside by a peg
const POINTER_RETURN_MS = 85;  // how quickly it springs back

// How large a skin can be, and how far out it lies, for a field of this many degrees:
// [degrees, width of the picture, distance from the centre for pistols, and for all other weapons].
// Worked out from the real pictures of 54 skins: with these, none reaches into the next field.
const SKIN_PLACES = [
    [9, 50, 160, 156], [12, 64, 153, 148], [15, 76, 148, 142], [18, 86, 144, 138],
    [21, 95, 140, 135], [24, 103, 136, 132], [27, 109, 134, 128], [30, 115, 131, 126]
];

// What an advantage looks like, in a box of 40 by 40: a star, and a card with a plus on another card
const ADVANTAGE_SIGNS = {
    promotions: 'M20 3L25.3 13.8L37.1 15.5L28.6 23.8L30.6 35.6L20 30L9.4 35.6L11.4 23.8L2.9 15.5L14.7 13.8Z',
    extraListings: 'M12 9V3H36V31H28M4 9H28V37H4ZM16 17V29M10 23H22'
};
const PROMOTION_DAYS = 7; // matches the server

let wheelData = null;   // the server's latest answer: { prizes, win, hasTradeLink }
let wheelPrizes = [];
let wheelFields = [];   // [{ prize, from, to, node }], in degrees clockwise from the top
let wheelAngle = 0;     // how far the wheel has been turned so far
let wheelSpinning = false;
let wheelAdmin = false;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const wheelNode = id => document.getElementById(id);
const copiesOnWheel = prizes => prizes.reduce((sum, p) => sum + p.quantity, 0);
function prizeDetails(p) {
    if (p.advantage === 'promotions') return `${p.amount === 1 ? 'Puts' : 'Each one puts'} one of your listings first on the market for ${PROMOTION_DAYS} days`;
    if (p.advantage === 'extraListings') return `Room for ${p.amount} more listing${p.amount === 1 ? '' : 's'} on the market`;
    return [p.condition, p.rarity, p.statBoost ? 'Stat Boost' : null].filter(Boolean).join(' · ');
}

// Small chances keep a decimal, so nothing is ever shown as 0%
function chanceText(quantity, total) {
    const percent = 100 * quantity / total;
    const shown = percent >= 10 ? Math.round(percent) : percent >= 0.1 ? Math.round(percent * 10) / 10 : '<0.1';
    return `${shown}% chance`;
}

// --- DRAWING ---
// The fields are as large as the chances really are. A prize with many copies gets several fields,
// spread around the wheel, that add up to its share.
function layOutFields(prizes) {
    const total = copiesOnWheel(prizes);
    return prizes
        .flatMap((prize, i) => {
            const share = 360 * prize.quantity / total;
            const pieces = Math.ceil(share / WHEEL_WIDEST - 1e-9);
            return Array.from({ length: pieces }, (_, n) => ({ prize, size: share / pieces, place: (n + 0.5) / pieces + i * 1e-6 }));
        })
        .sort((a, b) => a.place - b.place)
        .map((field, i, all) => {
            const from = all.slice(0, i).reduce((sum, f) => sum + f.size, 0);
            return { prize: field.prize, from, to: from + field.size };
        });
}

function svgNode(name, attributes) {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
}

function wheelPoint(degrees, radius) {
    const a = (degrees - 90) * Math.PI / 180;
    return `${(200 + radius * Math.cos(a)).toFixed(2)} ${(200 + radius * Math.sin(a)).toFixed(2)}`;
}

// The place for a skin in a field of this size, in between the two nearest rows of SKIN_PLACES
function skinPlace(size, isPistol) {
    const next = Math.max(1, SKIN_PLACES.findIndex(row => row[0] >= size - 1e-6));
    const [low, high] = [SKIN_PLACES[next - 1], SKIN_PLACES[next]];
    const between = column => low[column] + (high[column] - low[column]) * (size - low[0]) / (high[0] - low[0]);
    return { width: between(1), distance: between(isPistol ? 2 : 3) };
}

// The sign of an advantage and its amount, upright when the field is at the top. As large as the
// field allows: neither the sign nor the text below it may reach into the next field.
function drawAdvantage(prize, from, size) {
    const text = `+${prize.amount}`;
    const slope = Math.tan(size / 2 * Math.PI / 180);
    const fits = (width, below) => 255 * slope / (width + 1.7 * below * slope); // a width at this distance below the middle
    const scale = Math.min(1.3, fits(40, 20), fits(10 * text.length + 4, 38));
    const sign = svgNode('g', { class: 'wheel-sign', transform: `rotate(${(from + size / 2).toFixed(2)} 200 200) translate(200 50) scale(${scale.toFixed(3)})` });
    const amount = svgNode('text', { x: 0, y: 36 });
    amount.textContent = text;
    sign.append(svgNode('path', { d: ADVANTAGE_SIGNS[prize.advantage], transform: 'translate(-20 -20)' }), amount);
    return sign;
}

function drawField({ prize, from, to }, index) {
    const group = svgNode('g', { class: index % 2 ? 'wheel-field odd' : 'wheel-field' });
    if (/^#[0-9a-f]{6}$/i.test(prize?.color || '')) group.style.setProperty('--rarity-color', prize.color);
    const size = to - from;
    group.append(size > 359.9
        ? svgNode('circle', { cx: 200, cy: 200, r: WHEEL_RADIUS })
        : svgNode('path', { d: `M200 200L${wheelPoint(from, WHEEL_RADIUS)}A${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 0 1 ${wheelPoint(to, WHEEL_RADIUS)}Z` }));

    // The skin lies along its field, as large as the field allows. Long weapons point outwards. A
    // pistol points inwards: its wide grip needs the wide end of the field, and pistols that point
    // outwards crowd together around the middle. Skins are left out where they would be too small.
    if (prize && size >= SKIN_PLACES[0][0] && Object.hasOwn(ADVANTAGE_SIGNS, prize.advantage || '')) {
        group.append(drawAdvantage(prize, from, size));
    } else if (prize && size >= SKIN_PLACES[0][0] && isSkinPicture(prize.image)) {
        const large = isSkinPicture(prize.imageLarge);
        const isPistol = /\b(PISTOL|REVOLVER)\b/i.test(prize.name);
        const { width, distance } = skinPlace(size, isPistol);
        const middle = 200 - distance;
        const picture = svgNode('image', { // Steam's small pictures are square, the large ones twice as wide as high
            href: skinAddress(large ? prize.imageLarge : prize.image), width, height: width, x: 200 - width / 2, y: middle - width / 2,
            transform: `rotate(${(from + size / 2).toFixed(2)} 200 200) rotate(${isPistol ? -90 : 90} 200 ${middle})`
        });
        if (large) picture.addEventListener('error', () => picture.setAttribute('href', skinAddress(prize.image)), { once: true });
        group.append(picture);
    }
    return group;
}

// The pegs on the rim that the pointer ticks against, and the turning handle in the middle
function drawFittings() {
    const pegs = wheelFields.map(({ from }) => {
        const [cx, cy] = wheelPoint(from, WHEEL_RADIUS - 5).split(' ');
        return svgNode('circle', { class: 'wheel-peg', cx, cy, r: 3.6 });
    });
    const handle = svgNode('g', { class: 'wheel-handle' });
    handle.append(svgNode('circle', { cx: 200, cy: 200, r: 47 }), svgNode('circle', { cx: 200, cy: 200, r: 10 }));
    for (let i = 0; i < 5; i++) {
        const [x, y] = wheelPoint(i * 72, 30).split(' ');
        handle.append(svgNode('path', { d: `M${wheelPoint(i * 72, 10)}L${wheelPoint(i * 72, 26)}` }), svgNode('circle', { cx: x, cy: y, r: 4 }));
    }
    return [...pegs, handle];
}

function drawWheel(prizes) {
    wheelPrizes = prizes;
    const empty = copiesOnWheel(prizes) === 0;
    wheelFields = empty
        ? Array.from({ length: 12 }, (_, i) => ({ prize: null, from: i * 30, to: (i + 1) * 30 }))
        : layOutFields(prizes);
    for (const [i, field] of wheelFields.entries()) field.node = drawField(field, i);
    wheelNode('wheelDisc').replaceChildren(...wheelFields.map(f => f.node), ...drawFittings());
    wheelNode('wheelFrame').classList.toggle('no-skins', empty);
    showStock(prizes);
}

// The prizes under the wheel, the likeliest first, each with its exact chance
function showStock(prizes) {
    const total = copiesOnWheel(prizes);
    wheelNode('wheelStock').hidden = total === 0;
    wheelNode('wheelOdds').textContent = total === 1 ? 'One prize is left.'
        : `${total.toLocaleString('en-US')} prizes are left. Each one has the same chance, and a prize leaves the wheel when somebody wins it.`;
    wheelNode('wheelPool').replaceChildren(...[...prizes].sort((a, b) => b.quantity - a.quantity).map(p => {
        // "2 promotions ×3" could be read as six of them
        const row = prizeRow(p, p.quantity === 1 ? p.name : p.advantage ? `${p.name} (${p.quantity} on the wheel)` : `${p.name} ×${p.quantity}`);
        const chance = document.createElement('div');
        chance.className = 'wheel-chance';
        chance.textContent = chanceText(p.quantity, total);
        row.lastElementChild.append(chance);
        return row;
    }));
}

function prizeRow(prize, title) {
    const row = document.createElement('div');
    fillPrizeRow(row, prize, title);
    return row;
}

function fillPrizeRow(row, prize, title) {
    row.classList.add('prize-row');
    if (/^#[0-9a-f]{6}$/i.test(prize.color || '')) row.style.setProperty('--rarity-color', prize.color);
    const info = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'inv-name';
    name.textContent = title;
    const meta = document.createElement('div');
    meta.className = 'inv-meta';
    meta.textContent = prizeDetails(prize);
    info.append(name, meta);
    const picture = Object.hasOwn(ADVANTAGE_SIGNS, prize.advantage || '') ? advantageSign(prize) : skinImage(prize.image, prize.imageLarge);
    row.replaceChildren(...(picture ? [picture] : []), info);
}

function advantageSign(prize) {
    const sign = svgNode('svg', { class: 'advantage-sign', viewBox: '0 0 40 40', 'aria-hidden': 'true' });
    sign.append(svgNode('path', { d: ADVANTAGE_SIGNS[prize.advantage] }));
    return sign;
}

// --- WHAT THE PLAYER SEES NEXT TO THE WHEEL ---
// Shows exactly one of: the sign-in button, the spin button, the trade URL form, the way to "My
// listings", or only text
function showWheelState(title, text, part = null) {
    wheelNode('wheelTitle').textContent = title;
    wheelNode('wheelText').textContent = text;
    wheelNode('wheelPrize').hidden = true;
    for (const id of ['wheelLogin', 'wheelSpin', 'wheelClaim', 'wheelUse']) wheelNode(id).hidden = id !== part;
    const hub = wheelNode('wheelHub');
    hub.disabled = part !== 'wheelSpin';
    wheelNode('wheelSpinBtn').disabled = false;
}

// An advantage is on the player's account already, so this says how to use it
function advantageHelp({ advantage, amount }) {
    if (advantage === 'extraListings') {
        return `They’re on your account already: you can have ${amount} more listing${amount === 1 ? '' : 's'} on the market at once.`;
    }
    return amount === 1
        ? `It’s on your account already. Press “Promote” on one of your listings, and it comes first on the market for ${PROMOTION_DAYS} days.`
        : `They’re on your account already. Press “Promote” on one of your listings to use one, and it comes first on the market for ${PROMOTION_DAYS} days.`;
}

function showWin(win) {
    if (win.prize.advantage) {
        showWheelState(`You won ${win.prize.name}`, advantageHelp(win.prize), 'wheelUse');
    } else if (win.state === 'returned') {
        showWheelState('Your spin is used', 'You won a skin, but it went back on the wheel because it wasn’t collected in time or the rules were broken.');
    } else if (win.state === 'delivered') {
        showWheelState('You already won', 'Your skin was sent to you. Enjoy it, or swap it on the market.');
    } else {
        showWheelState('You won a skin', win.hasTradeLink
            ? 'We will send it to the trade URL below. This can take a few days. Accept the offer within 14 days, or the skin goes back on the wheel. Check first that it asks for nothing from you.'
            : 'One last step: enter your trade URL within 14 days, so we can send it to you.', 'wheelClaim');
        wheelNode('wheelClaimBtn').textContent = win.hasTradeLink ? 'Change trade URL' : 'Save trade URL';
    }
    fillPrizeRow(wheelNode('wheelPrize'), win.prize, win.prize.name);
    wheelNode('wheelPrize').hidden = false;
}

function showWheel(data) {
    wheelData = data;
    const { prizes, win, hasTradeLink } = data;
    drawWheel(prizes);
    const open = copiesOnWheel(prizes) > 0;
    if (win) {
        showWin(win);
    } else if (wheelAdmin) {
        showWheelState('You run this wheel', open
            ? 'Admins can’t win. A test spin shows what players see, and gives nothing away.'
            : 'It’s empty, so players can’t spin yet. Put prizes on it on the admin page.', open ? 'wheelSpin' : null);
        wheelNode('wheelSpinBtn').textContent = 'Test spin';
        wheelNode('wheelTerms').hidden = true;
    } else if (!open) {
        showWheelState('The wheel is empty', getSavedUser()
            ? 'All prizes are gone for now. You keep your free spin, so come back when there are new ones.'
            : 'There are no prizes on it right now. Come back soon: your first spin will be free.');
    } else if (getSavedUser() && hasTradeLink === false) {
        showWheelState('You have a free spin', 'First enter your trade URL. If you win a skin, that is where we send it. Then you can spin.', 'wheelClaim');
        wheelNode('wheelClaimBtn').textContent = 'Save and go to the wheel';
    } else if (getSavedUser()) {
        showWheelState('Your spin is ready', 'You get one, and you can’t lose: every field is a prize.', 'wheelSpin');
    } else {
        showWheelState('One free spin for you', 'Sign in with Steam and spin once for free. You can’t lose: every field is a prize.', 'wheelLogin');
    }
}

// --- SPINNING ---
// Turns the wheel until the pointer is on a field of this prize, at a random spot inside the field
function turnTo(marketName) {
    const fields = wheelFields.filter(f => f.prize.marketName === marketName);
    const field = fields[Math.floor(Math.random() * fields.length)];
    const spot = field.from + (field.to - field.from) * (0.12 + 0.76 * Math.random());
    const now = ((wheelAngle % 360) + 360) % 360;
    wheelAngle += 360 * WHEEL_TURNS + (((360 - spot - now) % 360) + 360) % 360;
    wheelNode('wheelDisc').style.transform = `rotate(${wheelAngle}deg)`;

    const still = reducedMotion.matches;
    const stopTicking = still ? () => {} : startTicking();
    return new Promise(resolve => setTimeout(() => {
        stopTicking();
        wheelNode('wheelFrame').classList.add('stopped');
        field.node.classList.add('won');
        resolve();
    }, still ? 0 : WHEEL_SPIN_MS + 150));
}

// While the wheel turns, every peg that passes knocks the pointer aside, and it springs back
function startTicking() {
    const disc = wheelNode('wheelDisc');
    const pointer = wheelNode('wheelPointer');
    let field = -1;
    let push = 0;
    let before = performance.now();
    let frame = 0;
    const step = now => {
        const { a, b } = new DOMMatrix(getComputedStyle(disc).transform);
        const under = (360 - Math.atan2(b, a) * 180 / Math.PI) % 360; // the place on the wheel below the pointer
        const current = wheelFields.findIndex(f => under < f.to);
        push = current !== field && field !== -1 ? 1 : push * Math.exp((before - now) / POINTER_RETURN_MS);
        field = current;
        before = now;
        pointer.style.transform = `rotate(${(-POINTER_PUSH * push).toFixed(1)}deg)`;
        frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
        cancelAnimationFrame(frame);
        pointer.style.transform = '';
    };
}

// A short burst of banknotes out of the wheel. Only for show; it removes itself.
function throwBanknotes() {
    if (reducedMotion.matches || document.hidden) return;
    const wheel = wheelNode('wheelFrame').getBoundingClientRect();
    const x = wheel.left + wheel.width / 2;
    const y = wheel.top + wheel.height / 2;
    const count = window.innerWidth < 700 ? 22 : 36;
    const layer = document.createElement('div');
    layer.className = 'banknotes';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    const between = (low, high) => low + (high - low) * Math.random();
    const flights = Array.from({ length: count }, (_, i) => {
        const note = document.createElement('div');
        note.className = 'banknote';
        layer.append(note);
        const side = (i / (count - 1) * 2 - 1) * wheel.width * 0.95 + between(-40, 40);
        const top = y - wheel.height * between(0.45, 1);
        const turn = between(-260, 260);
        const at = (px, py, scale, share) => `translate(${px}px, ${py}px) rotate(${turn * share}deg) rotateX(${between(300, 900) * share}deg) scale(${scale})`;
        return note.animate([
            { transform: at(x, y, 0.3, 0), opacity: 1, easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)' },
            { transform: at(x + side * 0.8, top, 1, 0.4), opacity: 1, offset: 0.36, easing: 'cubic-bezier(0.5, 0, 0.8, 0.7)' },
            { transform: at(x + side * 1.15, window.innerHeight + 80, 1, 1), opacity: 1 }
        ], { duration: between(1700, 2600), delay: between(0, 180), fill: 'both' }).finished;
    });
    Promise.allSettled(flights).then(() => layer.remove());
}

// The admin's test spin: the same chances, but only in the browser
function testSpin() {
    let ticket = Math.floor(Math.random() * copiesOnWheel(wheelPrizes));
    const prize = wheelPrizes.find(p => (ticket -= p.quantity) < 0);
    return { prizes: wheelPrizes, win: { prize } };
}

async function spinWheel() {
    if (wheelSpinning) return;
    wheelSpinning = true;
    const button = wheelNode('wheelSpinBtn');
    const label = button.textContent;
    const giveBack = holdFocus(wheelNode('wheelSpin'));
    button.disabled = true;
    wheelNode('wheelHub').disabled = true;
    button.textContent = 'Spinning…';
    try {
        const result = wheelAdmin ? testSpin() : await apiRequest('/api/wheel/spin', { method: 'POST' });
        wheelNode('wheelFrame').classList.remove('stopped');
        drawWheel(result.prizes); // the prizes may have changed since the page was opened
        // On a phone the button is below the wheel, so bring the wheel into view
        wheelNode('wheelFrame').scrollIntoView({ block: 'nearest' });
        await turnTo(result.win.prize.marketName);
        throwBanknotes();
        if (wheelAdmin) {
            showWheelState('Test spin', 'A player would have won this prize. Nothing was given away.', 'wheelSpin');
            fillPrizeRow(wheelNode('wheelPrize'), result.win.prize, result.win.prize.name);
            wheelNode('wheelPrize').hidden = false;
        } else {
            wheelData = { ...wheelData, win: result.win };
            showWin(result.win);
            // The wheel stays as it was for this spin, but the list below is up to date
            showStock(result.prizes.map(p => (p.marketName === result.win.prize.marketName ? { ...p, quantity: p.quantity - 1 } : p))
                .filter(p => p.quantity > 0));
        }
    } catch (err) {
        showToast(err.message);
        await loadWheel(); // for example, the spin was already used in another tab
        // Some reasons take longer to read than the message at the bottom stays, such as a Steam account that is too new
        if (wheelData && !wheelData.win && err.status !== 0) wheelNode('wheelText').textContent = err.message;
    } finally {
        button.textContent = label;
        wheelSpinning = false;
        giveBack(wheelNode('wheelSpin').hidden || button.disabled ? wheelNode('wheelTitle') : button);
    }
}

// --- WHERE THE SKIN GOES ---
function tradeLinkSaved() {
    if (wheelNode('wheelClaim').hidden) return;
    if (!wheelData?.win) {
        showWheel({ ...wheelData, hasTradeLink: true });
        return;
    }
    wheelNode('wheelText').textContent = 'All set. We will send your skin to this trade URL. Accept the offer within 14 days, or the skin goes back on the wheel. Check first that it asks for nothing from you.';
    wheelNode('wheelClaimBtn').textContent = 'Change trade URL';
}

async function saveWheelTradeLink(event) {
    event.preventDefault();
    const tradeLink = wheelNode('wheelTradeLink').value.trim();
    const problem = tradeLinkProblem(tradeLink, getSavedUser()?.steamId || 0);
    if (problem) {
        showToast(problem);
        // The message goes away again, so the reason also stays below the box
        wheelNode('wheelTradeLink').nextElementSibling.textContent = problem;
        wheelNode('wheelTradeLink').focus();
        return;
    }
    const button = wheelNode('wheelClaimBtn');
    const giveBack = holdFocus(wheelNode('wheelClaim'));
    button.disabled = true;
    try {
        const data = await apiRequest('/api/me/trade-link', { method: 'POST', body: JSON.stringify({ tradeLink }) });
        showToast(data.message);
        tradeLinkSaved();
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
        giveBack(wheelNode('wheelClaim').hidden ? wheelNode('wheelSpinBtn') : button); // the wheel can be spun now
    }
}

async function loadWheel() {
    const slow = setTimeout(() => { wheelNode('wheelText').textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    const load = async () => {
        const account = loadMe();
        const data = await apiRequest('/api/wheel').finally(() => clearTimeout(slow));
        // The wheel doesn't wait long for the account, which only tells whether this is the admin
        return [data, await Promise.race([account, new Promise(resolve => setTimeout(resolve, SERVER_SLOW_MS, null))])];
    };
    const answers = await keepTrying(load, (err, again) => showWheelState('Could not load the wheel', failText(err, again)));
    if (!answers) return;
    const [data, me] = answers;
    wheelAdmin = me?.isAdmin === true;
    showWheel(data);
}

document.addEventListener('DOMContentLoaded', () => {
    drawWheel([]);
    wheelNode('wheelSpinBtn').addEventListener('click', spinWheel);
    wheelNode('wheelHub').addEventListener('click', spinWheel);
    wheelNode('wheelClaim').addEventListener('submit', saveWheelTradeLink);
    document.addEventListener('tradelinksaved', tradeLinkSaved);
    loadWheel();
});
