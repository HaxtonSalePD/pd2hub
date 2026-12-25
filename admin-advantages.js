// --- ADVANTAGES (admin page) ---
// Extra listings and promotions for single players.
// Uses el from admin.js, and apiRequest, isSteamAvatar and showToast from main.js.

let advantageLimits = null; // the normal listing limit and the largest numbers the server accepts
let foundPlayers = [];

// Rows whose player didn't change stay as they are, so numbers typed there but not saved are kept
function showPlayers(boxId, players, emptyText) {
    const box = document.getElementById(boxId);
    const before = new Map([...box.children].map(row => [row.playerKey, row]));
    box.replaceChildren(...(players.length > 0
        ? players.map(p => before.get(JSON.stringify(p)) || createPlayerRow(p))
        : [el('p', 'winner-meta', emptyText)]));
}

function giftBox(label, value, max) {
    const wrap = el('label', null, label);
    const input = el('input', 'admin-input');
    Object.assign(input, { type: 'number', min: 0, max, step: 1, value, required: true });
    wrap.append(input);
    return { wrap, input };
}

function createPlayerRow(player) {
    const row = el('div', 'winner-row');
    row.playerKey = JSON.stringify(player);
    if (isSteamAvatar(player.avatar)) {
        const avatar = el('img');
        avatar.src = player.avatar;
        avatar.alt = '';
        avatar.width = 48;
        avatar.height = 48;
        row.append(avatar);
    }
    const info = el('div', 'winner-info');
    const name = el('a', 'winner-name', player.username);
    name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(player.steamId)}`;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.title = 'View Steam profile';
    const limit = player.isAdmin ? 'no limit, because this is an admin' : `${advantageLimits.baseListings + player.extraListings} allowed`;
    info.append(name, el('p', 'winner-meta', `${player.activeListings} listing${player.activeListings === 1 ? '' : 's'} up, ${limit}`
        + (player.promotedListings > 0 ? `. ${player.promotedListings} promoted right now` : '')));

    const form = el('form', 'player-gifts');
    const extra = giftBox('Extra listings', player.extraListings, advantageLimits.maxExtraListings);
    extra.input.disabled = player.isAdmin;
    const promotions = giftBox('Promotions left', player.promotions, advantageLimits.maxPromotions);
    const save = el('button', 'btn', 'Save');
    save.type = 'submit';
    save.disabled = true;
    form.addEventListener('input', () => {
        save.disabled = extra.input.value === String(player.extraListings) && promotions.input.value === String(player.promotions);
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        savePlayer(player, Number(extra.input.value), Number(promotions.input.value), save);
    });
    form.append(extra.wrap, promotions.wrap, save);
    row.append(info, form);
    return row;
}

// Only the difference is sent, so what the player used or won in the meantime is kept
async function savePlayer(player, extraListings, promotions, button) {
    button.disabled = true;
    try {
        renderAdvantages(await apiRequest('/api/admin/advantages', {
            method: 'POST',
            body: JSON.stringify({
                steamId: player.steamId,
                extraListingsChange: extraListings - player.extraListings,
                promotionsChange: promotions - player.promotions
            })
        }), player.steamId);
        showToast(`Saved for ${player.username}.`);
    } catch (err) {
        showToast(err.message);
        button.disabled = false;
    }
}

// `savedId` is the player who was just changed; their row in the search results follows
function renderAdvantages(data, savedId = null) {
    const { given, ...limits } = data;
    advantageLimits = limits;
    showPlayers('advantagesList', given, 'Nobody has an advantage yet. Find a player first.');
    if (!savedId) return;
    foundPlayers = foundPlayers.map(p => (p.steamId !== savedId ? p
        : given.find(g => g.steamId === savedId) || { ...p, extraListings: 0, promotions: 0 }));
    if (foundPlayers.length > 0) showPlayers('playerResults', foundPlayers, '');
}

async function searchPlayers(event) {
    event.preventDefault();
    const button = document.getElementById('playerSearchBtn');
    button.disabled = true;
    try {
        foundPlayers = await apiRequest(`/api/admin/players?q=${encodeURIComponent(document.getElementById('playerQuery').value.trim())}`);
        showPlayers('playerResults', foundPlayers, 'No player found. They have to sign in on PD2Hub once before you can give them something.');
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
    }
}

async function loadAdvantages() {
    try {
        renderAdvantages(await apiRequest('/api/admin/advantages'));
        document.getElementById('advantagesPanel').hidden = false;
    } catch (err) {
        showToast(err.message);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('playerSearch').addEventListener('submit', searchPlayers);
});
