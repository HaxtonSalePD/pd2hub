// --- TF2 METAL CALCULATOR (trading page) ---
// Four linked boxes: whichever one the visitor types in, the others show the same amount.
// Uses apiRequest and metalText from main.js.

const RATE_REFRESH_MS = 5 * 60 * 1000;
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

// Players write 1 scrap as 0.11 refined and 1 reclaimed as 0.33, so cut off instead of rounding
const cutDecimals = n => String(Math.floor(n * 100 + 1e-6) / 100);
// Small amounts of money get a third decimal, because 1 scrap is worth less than a cent
const dollars = scrap => {
    const value = scrap * metalRate.refinedCents / 900;
    return value.toFixed(value < 0.1 ? 3 : 2);
};

function updateCalculator() {
    const typed = calc(lastEdited).value;
    const others = Object.keys(SCRAP_IN).filter(id => id !== lastEdited);
    const amount = Number(typed);
    if (typed === '' || !(amount >= 0)) {
        for (const id of others) calc(id).value = '';
        calc('calcResult').textContent = 'Type an amount in any box.';
        return;
    }
    // Scrap is the smallest piece of metal, so every amount becomes whole scrap
    const exact = amount * SCRAP_IN[lastEdited]();
    const scrap = Math.round(exact);
    for (const id of others) {
        if (id === 'calcDollars') calc(id).value = metalRate ? dollars(scrap) : '';
        else calc(id).value = cutDecimals(scrap / SCRAP_IN[id]());
    }
    const worth = metalRate ? `, worth about $${dollars(scrap)}` : '';
    calc('calcResult').textContent = scrap > 0
        ? `${lastEdited === 'calcDollars' ? 'Closest amount of metal' : 'In metal'}: ${metalText(scrap)}${worth}.`
        : amount > 0 ? 'That is less than 1 scrap.' : 'Nothing to pay.';
}

function showRate() {
    const { refinedCents, keyRefined, keyCents, updatedAt } = metalRate;
    const parts = [`1 refined is worth about $${(refinedCents / 100).toFixed(4)}.`];
    if (updatedAt) {
        const when = new Date(updatedAt);
        const sameDay = when.toDateString() === new Date().toDateString();
        const time = when.toLocaleString([], { ...(sameDay ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });
        parts.push(`1 TF2 key costs ${keyRefined} refined, or $${(keyCents / 100).toFixed(2)} on Steam.`, `Last updated: ${time}.`);
    } else {
        parts.push('This is a fixed estimate, because the live rate is not available right now.');
    }
    calc('calcRate').textContent = parts.join(' ');
}

async function loadRate() {
    try {
        const rate = await apiRequest('/api/metal-rate');
        if (!(rate.refinedCents > 0)) return;
        metalRate = rate;
        calc('calcDollars').disabled = false;
        showRate();
        // Never touches the box being typed in
        updateCalculator();
    } catch {
        // The metal boxes work without a rate, and the next try follows
        if (!metalRate) calc('calcRate').textContent = 'The dollar rate can’t be reached right now. The metal boxes still work.';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    for (const id of Object.keys(SCRAP_IN)) {
        calc(id).addEventListener('input', () => {
            lastEdited = id;
            updateCalculator();
        });
    }
    updateCalculator();
    loadRate();
    setInterval(() => { if (!document.hidden) loadRate(); }, RATE_REFRESH_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadRate(); });
});
