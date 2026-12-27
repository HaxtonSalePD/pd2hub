// --- "WHAT IS MY INVENTORY WORTH?" ---
// Adds up the Steam prices of the visitor's own skins. The server reads the inventory from Steam and
// saves nothing of it. Uses watchInventory, checkText, skinTile, make and showInventoryProblem from inventory.js,
// and centsToUsd, splitPrice and getSavedUser from main.js.

const CHEAP_CENTS = 10;     // up to here, Steam and the publisher take a fifth of the price or more
const TOP_SHOWN = 6;
const ROWS_SHOWN = 25;
const worthPart = id => document.getElementById(id);
const priced = skin => skin.steamPriceCents > 0;
const keptFor = skin => splitPrice(skin.steamPriceCents).kept;
const sum = (skins, value) => skins.reduce((total, skin) => total + value(skin) * skin.count, 0);
const number = n => n.toLocaleString('en-US');
const dollars = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

let ownSkins = [];
let allRows = false;

function statTile(label, value) {
    const box = make('div', 'stat-tile');
    box.append(make('p', 'stat-label', label), make('p', 'stat-value', value));
    return box;
}

function showWorth(data) {
    const { items, truncated } = data;
    ownSkins = items;
    const known = items.filter(priced);
    const copies = items.reduce((total, skin) => total + skin.count, 0);
    const worth = sum(known, skin => skin.steamPriceCents);
    const kept = sum(known, keptFor);
    const none = items.filter(skin => !skin.pending && !priced(skin)).length;

    worthPart('worthStatus').textContent = items.length === 0 ? ''
        : checkText(data) ?? `That’s all of them.${none > 0 ? ` ${none === 1 ? 'One skin has' : `${number(none)} skins have`} no price: nobody is selling ${none === 1 ? 'it' : 'them'} on Steam right now, or Steam did not answer.` : ''}`
            + (truncated ? ' Your inventory is so large that Steam only showed a part of it.' : '');
    worthPart('worthEmpty').hidden = items.length > 0;
    worthPart('worthResult').hidden = items.length === 0;
    if (items.length === 0) return;

    worthPart('worthTiles').replaceChildren(
        statTile('Worth on Steam', dollars(worth)),
        statTile('If you sold it all there', dollars(kept)),
        statTile('Lost to fees', worth > 0 ? `${Math.round(100 * (worth - kept) / worth)}%` : '–'),
        statTile(copies === items.length ? 'Skins' : `Skins, ${number(items.length)} different`, number(copies))
    );

    const best = [...known].sort((a, b) => b.steamPriceCents - a.steamPriceCents).slice(0, TOP_SHOWN);
    worthPart('worthBest').replaceChildren(...best.map(skin => skinTile(skin, [`${dollars(skin.steamPriceCents)}${skin.count > 1 ? ` each, ${number(skin.count)} copies` : ''}`])));
    worthPart('worthBestBox').hidden = best.length === 0;

    const cheap = known.filter(skin => skin.steamPriceCents <= CHEAP_CENTS);
    const cheapCopies = cheap.reduce((total, skin) => total + skin.count, 0);
    const cheapWorth = sum(cheap, skin => skin.steamPriceCents);
    const cheapKept = sum(cheap, keptFor);
    worthPart('worthCheapBox').hidden = cheap.length === 0;
    worthPart('worthCheap').textContent = `You have ${number(cheapCopies)} ${cheapCopies === 1 ? 'copy' : 'copies'} worth $0.10 or less, together ${dollars(cheapWorth)}. `
        + `Sold on Steam, ${cheapCopies === 1 ? 'it brings' : 'one by one, they bring'} you ${dollars(cheapKept)}, because fees take ${Math.round(100 * (cheapWorth - cheapKept) / cheapWorth)}%. `
        + 'A swap with another player costs no fee.';
    showRows();
}

function showRows() {
    const term = worthPart('worthFilter').value.trim().toLowerCase();
    const total = skin => (skin.steamPriceCents || 0) * skin.count;
    const wanted = ownSkins.filter(skin => skin.marketName.toLowerCase().includes(term)).sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
    const shown = allRows || term ? wanted : wanted.slice(0, ROWS_SHOWN);
    worthPart('worthRows').replaceChildren(...shown.map(skin => {
        const row = make('tr');
        const name = make('th', null, skin.name);
        name.scope = 'row';
        name.append(make('span', 'worth-kind', [skin.condition, skin.statBoost ? 'Stat Boost' : null].filter(Boolean).join(', ')));
        row.append(name, make('td', null, number(skin.count)), make('td', null, priced(skin) ? dollars(skin.steamPriceCents) : skin.pending ? '…' : 'none'),
            make('td', null, priced(skin) ? dollars(total(skin)) : '–'));
        return row;
    }));
    worthPart('worthFilter').hidden = ownSkins.length <= 8;
    worthPart('worthNone').hidden = shown.length > 0;
    worthPart('worthAll').hidden = shown.length === wanted.length;
    worthPart('worthAll').textContent = `Show all ${number(wanted.length)}`;
}

document.addEventListener('DOMContentLoaded', () => {
    const user = getSavedUser();
    worthPart('worthLogin').hidden = !!user;
    worthPart('worthMine').hidden = !user;
    if (!user) return;
    worthPart('worthFilter').addEventListener('input', showRows);
    worthPart('worthAll').addEventListener('click', () => {
        const giveBack = holdFocus(worthPart('worthAll'));
        allRows = true;
        showRows();
        giveBack(worthPart('worthFilter'));
    });
    watchInventory({
        onSkins: showWorth,
        onStatus: text => { worthPart('worthStatus').textContent = text; },
        onProblem: text => showInventoryProblem(worthPart('worthStatus'), text)
    });
});
