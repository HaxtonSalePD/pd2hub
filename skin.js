// --- A SKIN'S OWN PAGE (skins/<skin>.html, made by .github/skins/build.mjs) ---
// The page itself holds the Steam prices. This adds who has the skin up for trade right now.
// Uses apiRequest, keepTrying, failText, metalText, metalValueText and centsToUsd from main.js.

function tradeRow(listing) {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const price = document.createElement('strong');
    price.textContent = (listing.priceScrap > 0 ? metalText(listing.priceScrap) : `${centsToUsd(listing.priceCents)} in skins`)
        + (listing.quantity > 1 ? ' each' : '');
    const facts = document.createElement('p');
    facts.textContent = [
        listing.priceScrap > 0 ? `in TF2 metal, ${metalValueText(listing.priceCents)}` : 'at Steam prices',
        listing.condition, listing.statBoost ? 'Stat Boost' : null,
        listing.quantity > 1 ? `${listing.quantity} copies` : '1 copy',
        `from ${listing.sellerName}`
    ].filter(Boolean).join(' · ');
    text.append(price, facts);
    row.append(text);
    if (listing.tradeLink?.startsWith('https://steamcommunity.com/tradeoffer/new/')) {
        const offer = document.createElement('a');
        offer.className = 'btn';
        offer.href = listing.tradeLink;
        offer.target = '_blank';
        offer.rel = 'noopener noreferrer';
        offer.textContent = 'Send trade offer';
        row.append(offer);
    }
    return row;
}

async function loadTrades() {
    const name = document.getElementById('main').dataset.skin;
    const status = document.getElementById('tradesStatus');
    const list = document.getElementById('tradesList');
    const slow = setTimeout(() => { status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    const load = () => apiRequest(`/api/listings?${new URLSearchParams({ search: name.slice(0, 60), sort: 'price_asc' })}`).finally(() => clearTimeout(slow));
    const found = await keepTrying(load, (err, again) => { status.textContent = failText(err, again); });
    if (!found) return;
    const listings = found.filter(l => l.itemName === name); // the search also finds names that only contain it
    status.textContent = listings.length === 0
        ? 'Nobody has this one up for trade right now. If you have it, yours would be the only one.'
        : `${listings.length} listing${listings.length === 1 ? '' : 's'}. Read every item in a trade offer before you accept it.`;
    list.replaceChildren(...listings.map(tradeRow));
    list.hidden = listings.length === 0;
}

document.addEventListener('DOMContentLoaded', () => {
    loadTrades();
});
