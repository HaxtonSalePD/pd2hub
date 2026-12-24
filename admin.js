// --- GIVEAWAY ADMIN PAGE ---
// Uses getSavedUser, apiRequest and showToast from main.js.
// The backend decides who is an admin; this page only shows what the backend allows.

// Small helper so user text is always set with textContent (never innerHTML)
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// `canRedraw` is only for winners of the current round
function createWinnerRow(winner, isLatest, canRedraw) {
    const row = el('div', isLatest ? 'winner-row latest' : 'winner-row');

    if (isSteamAvatar(winner.avatar)) {
        const avatar = el('img');
        avatar.src = winner.avatar;
        avatar.alt = '';
        avatar.width = 48;
        avatar.height = 48;
        row.append(avatar);
    }

    const info = el('div', 'winner-info');

    const name = el('a', 'winner-name', winner.username);
    name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(winner.steamId)}`;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.title = 'View Steam profile';
    info.append(name);

    if (isLatest) {
        info.append(el('span', 'winner-badge', 'Latest winner'));
    }
    if (winner.replaced) info.append(el('p', 'winner-meta', 'Replaced: someone else was drawn for this prize.'));

    const drawnAt = new Date(winner.drawnAt).toLocaleString();
    info.append(el('p', 'winner-meta', (winner.prize ? `Won ${winner.prize}. ` : '')
        + `Drawn ${drawnAt} from ${winner.eligibleEntries} eligible entries`));
    row.append(info);

    if (!winner.replaced && winner.tradeLink && winner.tradeLink.startsWith('https://steamcommunity.com/tradeoffer/new/')) {
        const tradeBtn = el('a', 'btn-trade-offer', 'Send prize');
        tradeBtn.href = winner.tradeLink;
        tradeBtn.target = '_blank';
        tradeBtn.rel = 'noopener noreferrer';
        tradeBtn.title = 'Opens a Steam trade offer to this winner';
        row.append(tradeBtn);
    }
    if (canRedraw && !winner.replaced) {
        const redrawBtn = el('button', 'btn-small dismiss', 'Draw again');
        redrawBtn.type = 'button';
        redrawBtn.title = 'Draws someone else for this prize';
        redrawBtn.addEventListener('click', () => drawAgain(winner, redrawBtn));
        row.append(redrawBtn);
    }

    return row;
}

// Is a round running, how many prizes does it have, how many of them have no winner yet,
// and is a name drawn already?
let roundActive = false;
let roundPrizes = 0;
let prizesLeft = 0;
let roundHasWinners = false;
const drawsPerPrize = () => roundPrizes > 1 && document.getElementById('perPrizeChk').checked;
const winnersToDraw = () => (roundHasWinners ? prizesLeft : drawsPerPrize() ? roundPrizes : 1);

// The buttons only offer what the round allows right now
function updateRoundButtons() {
    const n = winnersToDraw();
    const drawBtn = document.getElementById('drawBtn');
    drawBtn.disabled = !roundActive || n === 0;
    drawBtn.textContent = roundActive && n === 0 ? 'Every prize has a winner'
        : roundHasWinners ? `Draw ${n} more winner${n === 1 ? '' : 's'}`
        : n > 1 ? `Draw ${n} winners` : 'Draw winner';
    document.getElementById('perPrizeChk').disabled = roundHasWinners; // fixed once a name is drawn
    const cancelBtn = document.getElementById('cancelGiveawayBtn');
    cancelBtn.disabled = !roundActive;
    cancelBtn.textContent = roundHasWinners ? 'Close finished giveaway' : 'Cancel current giveaway';
    document.getElementById('cancelHelp').textContent = roundHasWinners
        ? 'Ends this round without starting a new one. Its winners stay listed under past draws, with their trade links, but you can no longer draw again for them.'
        : 'Stops the current giveaway without drawing a winner. Entries are archived and the giveaway page tells visitors there is nothing running until you start a new one.';
}

// Saves the choice with the round, because visitors see it on the giveaway page
async function changeWinners() {
    const chk = document.getElementById('perPrizeChk');
    updateRoundButtons();
    chk.disabled = true;
    try {
        const data = await apiRequest('/api/admin/giveaway/winners', { method: 'POST', body: JSON.stringify({ perPrize: chk.checked }) });
        showToast(data.message);
    } catch (err) {
        chk.checked = !chk.checked;
        showToast(err.message);
    } finally {
        updateRoundButtons();
    }
}

function renderAdminData(data) {
    document.getElementById('entryCount').textContent = data.totalEntries;

    const prizeEl = document.getElementById('currentPrize');
    if (data.active === false) {
        prizeEl.replaceChildren('No active giveaway. Start one on this page.');
    } else {
        prizeEl.replaceChildren('Current prize: ', Object.assign(document.createElement('strong'), { textContent: data.prizeName }));
        if (data.startedAt) {
            prizeEl.append(`, running since ${new Date(data.startedAt).toLocaleDateString()}`);
        }
        if (data.endsAt) {
            const ended = new Date(data.endsAt) < new Date();
            const endBit = document.createElement('strong');
            endBit.textContent = ended
                ? (data.totalEntries === 0 ? '. It has ended and nobody entered: start a new round.' : '. It has ended: draw the winner!')
                : `, ends ${new Date(data.endsAt).toLocaleString()}`;
            if (ended) endBit.className = 'warn';
            prizeEl.append(endBit);
        }
    }
    roundActive = data.active !== false;
    roundPrizes = roundActive ? data.prizeUnits : 0;
    prizesLeft = data.prizesLeft;
    roundHasWinners = data.winners.length > 0;
    document.getElementById('perPrizeRow').style.display = roundPrizes > 1 ? 'flex' : 'none';
    document.getElementById('perPrizeChk').checked = data.perPrize === true;
    updateRoundButtons();

    document.getElementById('winnersList').replaceChildren(
        ...(roundHasWinners
            ? data.winners.map((winner, i) => createWinnerRow(winner, i === 0, true))
            : [el('p', 'winner-meta', roundActive ? 'No winners drawn yet in this round.' : 'No giveaway is running.')]),
        ...data.pastRounds.map(createPastRound)
    );
}

// An earlier round, folded up. Its winners may still be waiting for their prize.
function createPastRound(round) {
    const box = el('details', 'skin-group');
    box.append(el('summary', null, `${round.prizeName}, ended ${new Date(round.endedAt).toLocaleDateString()}`));
    const rows = el('div', 'skin-rows');
    rows.append(...round.winners.map(winner => createWinnerRow(winner, false, false)));
    box.append(rows);
    return box;
}

async function loadGiveawayAdmin() {
    const status = document.getElementById('adminStatus');
    const panel = document.getElementById('adminPanel');

    if (!getSavedUser()) {
        status.textContent = 'Sign in with Steam above to use the admin page.';
        panel.hidden = true;
        return;
    }

    status.textContent = 'Opening the safehouse… (the server may need a minute to wake up)';
    try {
        const data = await apiRequest('/api/admin/giveaway');
        status.textContent = '';
        panel.hidden = false;
        renderAdminData(data);
        loadReports();
        loadTraffic();
        loadSignIns();
    } catch (err) {
        status.textContent = err.message;
        panel.hidden = true;
        document.getElementById('trafficPanel').hidden = true;
        document.getElementById('signInPanel').hidden = true;
    }
}

// --- REPORTED LISTINGS ---
function createReportRow(report) {
    const row = el('div', 'winner-row');
    const info = el('div', 'winner-info');

    if (report.listing) {
        const price = report.listing.priceScrap > 0
            ? metalText(report.listing.priceScrap)
            : (report.listing.priceCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
        const name = el('a', 'winner-name', `${report.listing.itemName} — ${price}`);
        name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(report.listing.sellerSteamId)}`;
        name.target = '_blank';
        name.rel = 'noopener noreferrer';
        name.title = "View the seller's Steam profile";
        info.append(name);
        info.append(el('p', 'winner-meta', `Seller: ${report.listing.sellerName}`));
        if (report.listing.note) info.append(el('p', 'winner-meta', `Seller’s note: “${report.listing.note}”`));
    } else {
        info.append(el('span', 'winner-name', '(listing already removed)'));
    }

    const reportCount = report.count === 1 ? '1 report' : `${report.count} reports`;
    info.append(el('p', 'winner-meta', reportCount + (report.reasons.length ? ` — "${report.reasons.join('" · "')}"` : '')));
    row.append(info);

    const actions = el('div', 'report-actions');
    if (report.listing) {
        const removeBtn = el('button', 'btn-small remove', 'Remove');
        removeBtn.type = 'button';
        removeBtn.addEventListener('click', () => adminRemoveListing(report.listingId));
        actions.append(removeBtn);
    }
    const dismissBtn = el('button', 'btn-small dismiss', 'Dismiss');
    dismissBtn.type = 'button';
    dismissBtn.addEventListener('click', () => dismissReports(report.listingId));
    actions.append(dismissBtn);
    row.append(actions);

    return row;
}

async function loadReports() {
    const list = document.getElementById('reportsList');
    try {
        const reports = await apiRequest('/api/admin/reports');
        if (reports.length === 0) {
            list.replaceChildren(el('p', 'winner-meta', 'No reported listings. All quiet in the safehouse.'));
            return;
        }
        list.replaceChildren(...reports.map(createReportRow));
    } catch (err) {
        list.replaceChildren(el('p', 'winner-meta', err.message));
    }
}

async function adminRemoveListing(listingId) {
    if (!confirm('Remove this listing from the market? This cannot be undone.')) return;
    try {
        const data = await apiRequest(`/api/admin/listings/${encodeURIComponent(listingId)}`, { method: 'DELETE' });
        showToast(data.message);
        loadReports();
    } catch (err) {
        showToast(err.message);
    }
}

async function dismissReports(listingId) {
    if (!confirm('Dismiss all reports against this listing? It stays on the market.')) return;
    try {
        const data = await apiRequest(`/api/admin/reports/${encodeURIComponent(listingId)}`, { method: 'DELETE' });
        showToast(data.message);
        loadReports();
    } catch (err) {
        showToast(err.message);
    }
}

// --- PRIZE PICKER ---
let prizePool = []; // [{ item, quantity }]
let prizeInvItems = [];

// The full Steam name, because versions of one skin share the short one
const poolEntryText = ({ item, quantity }) => (item.marketName || item.name) + (quantity > 1 ? ` ×${quantity}` : '');

function updatePrizeHint() {
    document.getElementById('prizePickHint').textContent = prizePool.length > 0
        ? `${prizePool.length} item${prizePool.length === 1 ? '' : 's'} in the pool. Add more, or start the giveaway.`
        : `${prizeInvItems.length} item${prizeInvItems.length === 1 ? '' : 's'}. Click one to add it to the prize pool.`;
}

function renderPrizePool() {
    const list = document.getElementById('prizePoolList');
    if (prizePool.length === 0) {
        list.replaceChildren();
        return;
    }
    const header = el('p', 'winner-meta', 'Prize pool:');
    header.style.marginBottom = '0.4rem';
    list.replaceChildren(header, ...prizePool.map((entry, i) => {
        const row = el('div', 'winner-row');
        const info = el('div', 'winner-info');
        const name = el('span', 'inv-name', poolEntryText(entry));
        info.append(name);
        row.append(info);
        const removeBtn = el('button', 'btn-small dismiss', 'Remove');
        removeBtn.type = 'button';
        removeBtn.title = 'Remove from pool';
        removeBtn.addEventListener('click', () => {
            prizePool.splice(i, 1);
            renderPrizePool();
            updatePrizeHint();
            if (prizeInvItems.length) renderPrizeGrid(prizeInvItems);
        });
        row.append(removeBtn);
        return row;
    }));
}

// Versions of one skin (condition, Stat Boost) share a name; the full Steam name tells them apart
function isSameSkin(a, b) {
    return (a.marketName || a.name) === (b.marketName || b.name);
}

function renderPrizeGrid(items) {
    const grid = document.getElementById('prizeGrid');
    grid.replaceChildren(...items.map(item => {
        // item.available already excludes market listings and the RUNNING giveaway;
        // also subtract what's sitting in the pool being built right now
        const pooled = prizePool.find(entry => isSameSkin(entry.item, item))?.quantity || 0;
        const avail = (item.available ?? item.count) - pooled;
        if (avail <= 0) return null;
        const tile = el('div', 'inv-tile');
        const img = skinImage(item.image, item.imageLarge);
        if (img) tile.append(img);
        const name = el('div', 'inv-name', item.name);
        if (item.color && /^#[0-9a-f]{6}$/i.test(item.color)) tile.style.setProperty('--rarity-color', item.color);
        tile.append(name);
        const metaParts = [item.condition, item.rarity, item.statBoost ? 'Stat Boost' : null,
            avail < item.count ? `${avail} of ${item.count} left` : (item.count > 1 ? `${item.count} left` : null)].filter(Boolean);
        if (metaParts.length) tile.append(el('div', 'inv-meta', metaParts.join(' · ')));

        tile.tabIndex = 0;
        tile.setAttribute('role', 'button');
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tile.click(); } });
        tile.addEventListener('click', () => {
            if (prizePool.some(entry => isSameSkin(entry.item, item))) {
                showToast('That item is already in the prize pool.');
                return;
            }
            let quantity = 1;
            const left = avail;
            if (left > 1) {
                const answer = prompt(`How many? (you have ${left})`, '1');
                if (answer === null) return;
                quantity = Math.floor(Number(answer));
                if (!Number.isInteger(quantity) || quantity < 1 || quantity > left) {
                    showToast(`Please enter a number between 1 and ${left}.`);
                    return;
                }
            }
            prizePool.push({ item, quantity });
            renderPrizePool();
            renderPrizeGrid(prizeInvItems);
            updatePrizeHint();
        });
        return tile;
    }).filter(Boolean));
    grid.style.display = 'grid';
}

async function loadPrizeInventory() {
    const hint = document.getElementById('prizePickHint');
    const grid = document.getElementById('prizeGrid');
    hint.textContent = 'Opening your stash… (this can take a few seconds)';
    showSkeletonTiles(grid);
    try {
        const data = await apiRequest('/api/inventory');
        if (data.items.length === 0) {
            hint.textContent = 'No tradable PAYDAY 2 items found in your inventory.';
            return;
        }
        prizeInvItems = data.items;
        renderPrizeGrid(prizeInvItems);
        updatePrizeHint();
    } catch (err) {
        hint.textContent = 'Could not load your inventory. You can still type a prize name below.';
        showToast(err.message);
    } finally {
        clearSkeletonTiles(grid);
    }
}

// --- START NEW GIVEAWAY ---
async function startNewGiveaway() {
    const input = document.getElementById('newPrizeName');
    const prizeName = input.value.trim();
    const usingPool = prizePool.length > 0;
    if (!usingPool && prizeName.length < 3) {
        showToast('Pick skins for the pool, or enter a prize name (at least 3 characters).');
        return;
    }
    // For something that is not a number the field reports an empty value, which would mean "no end date"
    const daysInput = document.getElementById('giveawayDays');
    if (!daysInput.validity.valid) {
        showToast('“Runs for” must be a whole number of days from 1 to 60, or empty for no end date.');
        daysInput.focus();
        return;
    }
    const days = daysInput.value.trim();
    const poolLabel = prizePool.map(poolEntryText).join(' + ');
    const label = usingPool
        ? (prizeName ? `${prizeName} (${poolLabel})` : poolLabel)
        : prizeName;
    if (!confirm(`Start a new giveaway for "${label}"?\n\n${days ? `It runs for ${days} day${days === '1' ? '' : 's'}.` : 'It has no end date.'} All current entries and winners are archived, and everyone can enter again.`)) return;

    const btn = document.getElementById('startGiveawayBtn');
    btn.disabled = true;
    try {
        const data = await apiRequest('/api/admin/giveaway/new', {
            method: 'POST',
            body: JSON.stringify({
                ...(usingPool
                    ? { prizes: prizePool.map(entry => ({ itemName: entry.item.name, marketName: entry.item.marketName, quantity: entry.quantity })), prizeName }
                    : { prizeName }),
                durationDays: days || undefined
            })
        });
        showToast(data.message);
        input.value = '';
        daysInput.value = '';
        prizePool = [];
        renderPrizePool();
        if (prizeInvItems.length) loadPrizeInventory();
        await loadGiveawayAdmin();
    } catch (err) {
        showToast(err.message);
    } finally {
        btn.disabled = false;
    }
}

async function drawWinner() {
    const n = winnersToDraw();
    const what = roundHasWinners ? `Draw ${n} more winner${n === 1 ? '' : 's'} now, for the prize${n === 1 ? '' : 's'} nobody has won yet?`
        : drawsPerPrize() ? `Draw ${n} winners now, one per prize?`
        : roundPrizes > 1 ? `Draw ONE winner now, who gets all ${roundPrizes} prizes?`
        : 'Draw a winner now?';
    if (!confirm(`${what}\n\nThe result is saved and cannot be undone.`)) return;

    const drawBtn = document.getElementById('drawBtn');
    drawBtn.disabled = true;

    try {
        const data = await apiRequest('/api/admin/giveaway/draw', { method: 'POST' });
        showToast(data.message);
        await loadGiveawayAdmin();
    } catch (err) {
        showToast(err.message);
    } finally {
        updateRoundButtons();
    }
}

// Someone else for one prize, when its winner never accepted the trade
async function drawAgain(winner, button) {
    if (!confirm(`Draw someone else for ${winner.prize || 'this prize'}?\n\n${winner.username} loses the prize and can't be drawn again in this round. This cannot be undone.`)) return;
    button.disabled = true;
    try {
        const data = await apiRequest('/api/admin/giveaway/draw', { method: 'POST', body: JSON.stringify({ replace: winner.id }) });
        showToast(data.message);
        await loadGiveawayAdmin();
    } catch (err) {
        showToast(err.message);
        button.disabled = false;
    }
}

async function cancelGiveaway() {
    const question = roundHasWinners
        ? 'Close this finished giveaway?\n\nIts winners stay listed under past draws, but you can no longer draw again for them. The giveaway page closes until you start a new one.'
        : 'Cancel the current giveaway?\n\nNo winner is drawn, entries are archived, and the giveaway page closes until you start a new one.';
    if (!confirm(question)) return;
    try {
        const data = await apiRequest('/api/admin/giveaway', { method: 'DELETE' });
        showToast(data.message);
        await loadGiveawayAdmin();
    } catch (err) {
        showToast(err.message);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('drawBtn').addEventListener('click', drawWinner);
    document.getElementById('perPrizeChk').addEventListener('change', changeWinners);
    document.getElementById('startGiveawayBtn').addEventListener('click', startNewGiveaway);
    document.getElementById('pickPrizeBtn').addEventListener('click', loadPrizeInventory);
    document.getElementById('cancelGiveawayBtn').addEventListener('click', cancelGiveaway);
    loadGiveawayAdmin();
});
