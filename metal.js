// --- TF2 METAL CALCULATOR (trading page) ---
// Four linked boxes: whichever one the visitor types in, the others show the same amount,
// and the metal to hand over appears on the table.
// Uses apiRequest and metalText from main.js.

const RATE_REFRESH_MS = 5 * 60 * 1000;
const MOST_REFINED_SHOWN = 6;    // more than this becomes one stack with a number
const calc = id => document.getElementById(id);

let metalRate = null;            // the server's latest answer
let lastEdited = 'calcRefined';  // the box the others are worked out from

// How many scrap one of each is worth. Dollars depend on the live rate.
const SCRAP_IN = {
    calcRefined: () => 9,
    calcReclaimed: () => 3,
    calcScrap: () => 1,
    calcDollars: () => 900 / metalRate.refinedCents
};

// Accepts 0.5 and 0,5. A comma only separates thousands in amounts like 1,500.
function readAmount(text) {
    const clean = text.replace(/[\s$]/g, '');
    const plain = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(clean) ? clean.replace(/,/g, '') : clean.replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
}

// Players write 1 scrap as 0.11 refined and 1 reclaimed as 0.33, so cut off instead of rounding
const cutDecimals = n => String(Math.floor(n * 100 + 1e-6) / 100);
// Small amounts of money get a third decimal, because 1 scrap is worth less than a cent
const dollars = scrap => {
    const value = scrap * metalRate.refinedCents / 900;
    return value.toFixed(value > 0 && value < 0.1 ? 3 : 2);
};
// The same for a sentence, where long numbers get commas like the metal does: 1,500.00
const dollarsText = scrap => dollars(scrap).replace(/\B(?=(\d{3})+\.)/g, ',');

// Long numbers get smaller, so they always fit their box
const ruler = document.createElement('canvas').getContext('2d');
function fitBox(id) {
    const box = calc(id);
    box.style.fontSize = '';
    const style = getComputedStyle(box);
    const size = parseFloat(style.fontSize);
    ruler.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const needed = ruler.measureText(box.value || '0').width + 4;
    const sign = id === 'calcDollars' ? size : 0; // room for the dollar sign
    const scale = Math.min(1, (box.closest('.calc-tile').clientWidth - 16 - sign) / needed);
    if (scale < 1) box.style.fontSize = `${size * scale}px`;
    if (sign) box.style.width = `${Math.ceil(needed * scale)}px`; // keeps the sign next to the number
}

function setBox(id, value) {
    if (id !== lastEdited) calc(id).value = value;
    fitBox(id);
}

function updateCalculator() {
    const typed = calc(lastEdited).value.trim();
    const amount = readAmount(typed);
    const known = amount >= 0;
    // Scrap is the smallest piece of metal, so every amount becomes whole scrap
    const scrap = known ? Math.round(amount * SCRAP_IN[lastEdited]()) : 0;
    for (const id of Object.keys(SCRAP_IN)) {
        if (!known) setBox(id, '');
        else if (id === 'calcDollars') setBox(id, metalRate ? dollars(scrap) : '');
        else setBox(id, cutDecimals(scrap / SCRAP_IN[id]()));
    }

    calc('calcResult').textContent = scrap > 0
        ? metalText(scrap).replace(/ (?=[a-z])/g, '\u00a0') // a line never ends between a number and its metal
        : known && amount > 0 ? 'Less than 1 scrap' : 'Nothing yet';
    calc('calcWorth').textContent = scrap > 0
        ? (lastEdited === 'calcDollars' ? 'is the closest amount of metal' : 'to hand over')
            + (metalRate ? `, worth about $${dollarsText(scrap)}.` : '.')
        : known ? 'Scrap is the smallest piece of metal.' : typed === '' ? 'Type an amount in any box.' : 'Please type a number.';
    layOnTable(scrap);
}

// --- THE TABLE ---
function layOnTable(scrap) {
    const refined = Math.floor(scrap / 9);
    const pieces = [
        ...(refined > MOST_REFINED_SHOWN
            ? [['refined', refined]]
            : Array(refined).fill(['refined'])),
        ...Array(Math.floor(scrap % 9 / 3)).fill(['reclaimed']),
        ...Array(scrap % 3).fill(['scrap'])
    ];
    // Pieces that were already there stay put; only new ones are put down
    const before = { refined: [], reclaimed: [], scrap: [] };
    for (const node of calc('calcTable').children) before[node.dataset.kind].push(node);
    calc('calcTable').replaceChildren(...pieces.map(([kind, count], i) => {
        const node = before[kind].shift() || newPiece(kind);
        node.style.animationDelay = `${i * 35}ms`;
        node.querySelector('b')?.remove();
        if (count) {
            const badge = document.createElement('b');
            badge.textContent = `×${count.toLocaleString('en-US')}`;
            node.append(badge);
        }
        return node;
    }));
}

function newPiece(kind) {
    const node = document.createElement('div');
    node.className = 'calc-piece';
    node.dataset.kind = kind;
    node.append(document.querySelector(`.calc-tile .metal-${kind}`).cloneNode(true));
    return node;
}

// --- THE LIVE RATE ---
function showRate() {
    const { refinedCents, keyRefined, keyCents, updatedAt } = metalRate;
    for (const [name, cents] of [['Scrap', refinedCents / 9], ['Reclaimed', refinedCents / 3], ['Refined', refinedCents]]) {
        calc(`rate${name}`).textContent = `$${(cents / 100).toFixed(4)}`;
    }
    document.querySelector('[data-metal="Key"]').hidden = !keyRefined;
    if (keyRefined) {
        calc('keyName').textContent = `1 key = ${keyRefined}\u00a0ref`;
        calc('rateKey').textContent = `$${(keyCents / 100).toFixed(2)}`;
    }

    calc('calcLive').dataset.state = updatedAt ? 'live' : 'fixed';
    if (!updatedAt) {
        calc('calcLive').textContent = 'Fixed estimate, no live rate right now';
        return;
    }
    const when = new Date(updatedAt);
    const sameDay = when.toDateString() === new Date().toDateString();
    calc('calcLive').textContent = 'Live rate, updated '
        + when.toLocaleString([], { ...(sameDay ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
}

async function loadRate() {
    try {
        const rate = await apiRequest('/api/metal-rate');
        if (!(rate.refinedCents > 0)) return;
        metalRate = rate;
        calc('calcDollars').disabled = false;
        showRate();
        updateCalculator(); // never touches the box being typed in
    } catch {
        // The metal boxes work without a rate, and the next try follows
        if (!metalRate) calc('calcLive').textContent = 'No dollar rate right now, metal still works';
    }
}

// Puts an amount in a box as if it had been typed
function fillIn(id, value) {
    lastEdited = id;
    calc(id).value = value;
    updateCalculator();
}

document.addEventListener('DOMContentLoaded', () => {
    for (const id of Object.keys(SCRAP_IN)) {
        calc(id).addEventListener('input', () => fillIn(id, calc(id).value));
        calc(id).addEventListener('focus', () => calc(id).select());
    }
    document.querySelectorAll('.calc-rate').forEach(button => button.addEventListener('click', () => {
        if (button.dataset.metal !== 'Key') fillIn(`calc${button.dataset.metal}`, '1');
        else if (metalRate?.keyRefined) fillIn('calcRefined', String(metalRate.keyRefined));
    }));
    updateCalculator();
    const fitAll = () => Object.keys(SCRAP_IN).forEach(fitBox);
    new ResizeObserver(fitAll).observe(document.querySelector('.calc-tiles'));
    document.fonts.ready.then(fitAll);
    loadRate();
    setInterval(() => { if (!document.hidden) loadRate(); }, RATE_REFRESH_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadRate(); });
});
