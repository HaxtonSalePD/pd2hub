// --- WELCOME WHEEL (admin page) ---
// The skins on the wheel, and the players who won one and wait for it.
// Uses el, createSkinPicker and isSameSkin from admin.js, and apiRequest and showToast from main.js.

const WHEEL_CLAIM_DAYS = 14; // promised on rules.html
const skinCount = n => `${n.toLocaleString('en-US')} skin${n === 1 ? '' : 's'}`;

const wheelPicker = createSkinPicker({
    grid: 'wheelGrid', hint: 'wheelPickHint', list: 'wheelPoolList', listTitle: 'On the wheel:', canAddMore: true,
    hintText: () => 'Click a skin to put it on the wheel. Click it again to add more copies.',
    failText: 'Could not load your inventory. Try again in a few minutes.',
    onChange: () => { document.getElementById('saveWheelBtn').disabled = wheelChanges().length === 0; }
});

// What is different from the wheel on the server, as { marketName, change }. Sending only the
// difference means a skin won in the meantime is not put back by accident.
function wheelChanges() {
    const { pool, saved } = wheelPicker;
    const copies = (skins, item) => skins.find(entry => isSameSkin(entry.item, item))?.quantity || 0;
    const items = [...saved, ...pool.filter(entry => copies(saved, entry.item) === 0)].map(entry => entry.item);
    return items.map(item => ({ marketName: item.marketName, change: copies(pool, item) - copies(saved, item) }))
        .filter(({ change }) => change !== 0);
}

function renderWheelStatus(data) {
    const total = data.prizes.reduce((sum, p) => sum + p.quantity, 0);
    document.getElementById('wheelStatus').textContent = (total > 0
        ? `Open, with ${skinCount(total)} to win.`
        : 'Closed, because there are no skins on it.')
        + (data.spins > 0 ? ` ${data.spins.toLocaleString('en-US')} player${data.spins === 1 ? ' has' : 's have'} used their spin.` : ' Nobody has spun it yet.');
}

// `keepEdits` leaves skins that were picked but not saved yet in place
function renderWheelAdmin(data, keepEdits = false) {
    renderWheelStatus(data);
    if (!keepEdits || wheelChanges().length === 0) {
        const entries = () => data.prizes.map(({ quantity, ...item }) => ({ item, quantity }));
        wheelPicker.saved = entries();
        wheelPicker.pool = entries();
        wheelPicker.render();
    }

    document.getElementById('wheelWaiting').replaceChildren(...(data.waiting.length > 0
        ? data.waiting.map(createWheelWinRow)
        : [el('p', 'winner-meta', 'Nobody is waiting for a skin.')]));

    const done = document.getElementById('wheelDone');
    done.replaceChildren();
    if (data.done.length === 0) return;
    const box = el('details', 'skin-group');
    box.append(el('summary', null, 'Latest prizes sent or put back'));
    const rows = el('div', 'skin-rows');
    rows.append(...data.done.map(createWheelWinRow));
    box.append(rows);
    done.append(box);
}

function createWheelWinRow(win) {
    const row = el('div', 'winner-row');
    if (isSteamAvatar(win.avatar)) {
        const avatar = el('img');
        avatar.src = win.avatar;
        avatar.alt = '';
        avatar.width = 48;
        avatar.height = 48;
        row.append(avatar);
    }
    const info = el('div', 'winner-info');
    const name = el('a', 'winner-name', win.username);
    name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(win.steamId)}`;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.title = 'View Steam profile';
    info.append(name, el('p', 'winner-meta', `Won ${win.prize} on ${new Date(win.wonAt).toLocaleDateString()}`));
    row.append(info);
    if (win.state !== 'waiting') {
        info.append(el('p', 'winner-meta', win.state === 'delivered' ? 'Delivered' : 'Put back on the wheel'));
        return row;
    }

    const actions = el('div', 'report-actions');
    if (win.tradeLink?.startsWith('https://steamcommunity.com/tradeoffer/new/')) {
        const send = el('a', 'btn-trade-offer', 'Send prize');
        send.href = win.tradeLink;
        send.target = '_blank';
        send.rel = 'noopener noreferrer';
        send.title = 'Opens a Steam trade offer to this player';
        actions.append(send);
    } else {
        info.append(el('p', 'winner-meta', 'Has not entered a trade URL yet.'));
    }
    const settle = (label, title, state) => {
        const button = el('button', 'btn-small dismiss', label);
        button.type = 'button';
        button.title = title;
        button.addEventListener('click', () => settleWin(win, state, button));
        return button;
    };
    if (win.tradeLink) actions.append(settle('Delivered', 'The player accepted the trade', 'delivered'));
    actions.append(settle('Put back', 'Returns the skin to the wheel', 'returned'));
    row.append(actions);
    return row;
}

async function settleWin(win, state, button) {
    const until = new Date(new Date(win.wonAt).getTime() + WHEEL_CLAIM_DAYS * 24 * 60 * 60 * 1000);
    const question = state === 'delivered'
        ? `Did ${win.username} accept the trade for ${win.prize}?\n\nThe prize then leaves this list. This cannot be undone.`
        : `Put ${win.prize} back on the wheel?\n\n${win.username} loses it and gets no new spin. This cannot be undone.`
            + (until > new Date()
                ? `\n\nThe rules give players until ${until.toLocaleDateString()} to claim a prize. Only do this earlier if someone broke the rules, for example with a second account.`
                : '\n\nThe rules don’t count days a player spent waiting for your offer.');
    if (!confirm(question)) return;
    button.disabled = true;
    try {
        renderWheelAdmin(await apiRequest(`/api/admin/wheel/wins/${encodeURIComponent(win.steamId)}`, { method: 'POST', body: JSON.stringify({ state }) }), true);
        showToast(state === 'delivered' ? 'Marked as delivered.' : 'The skin is back on the wheel.');
    } catch (err) {
        showToast(err.message);
        button.disabled = false;
    }
}

async function saveWheel() {
    const button = document.getElementById('saveWheelBtn');
    if (wheelPicker.pool.length === 0 && !confirm('Take every skin off the wheel?\n\nThe wheel closes until you add skins again. Prizes that were already won still have to be sent.')) return;
    button.disabled = true;
    try {
        renderWheelAdmin(await apiRequest('/api/admin/wheel', { method: 'POST', body: JSON.stringify({ changes: wheelChanges() }) }));
        showToast('Wheel saved.');
        // Both pickers show what is still free
        wheelPicker.reload();
        giveawayPicker.reload();
    } catch (err) {
        showToast(err.message);
        button.disabled = false;
    }
}

async function loadWheelAdmin() {
    try {
        renderWheelAdmin(await apiRequest('/api/admin/wheel'), true);
        document.getElementById('wheelPanel').hidden = false;
    } catch (err) {
        showToast(err.message);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('pickWheelBtn').addEventListener('click', wheelPicker.load);
    document.getElementById('saveWheelBtn').addEventListener('click', saveWheel);
});
