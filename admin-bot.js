// --- PRIZE BOT (admin page) ---
// The switch of the prize bot, how it is doing, and the skins it sends. The panel stays hidden while
// the server has no bot. Uses el and BOT_STATES from admin.js, loadWheelAdmin from admin-wheel.js, and
// apiRequest and showToast from main.js.

const timeText = date => new Date(date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

function renderBot(data) {
    document.getElementById('botPanel').hidden = !data.configured;
    if (!data.configured) return;

    const line = document.getElementById('botStatus');
    line.replaceChildren(el('strong', null, data.on ? 'On' : 'Off'), data.on ? ', it sends won skins by itself.' : ', nothing new is sent.');
    document.getElementById('botSeen').textContent = data.seenAt
        ? `Last in touch: ${timeText(data.seenAt)}. Offers sent in the last 24 hours: ${data.sentToday} of at most ${data.dailyLimit}.`
        : 'It has never been in touch. Start the bot on its computer.';
    const trouble = [
        data.quiet && data.seenAt ? 'The bot has been quiet for more than an hour. Is its computer on?' : null,
        data.problem ? `Its last round stopped: ${data.problem}` : null
    ].filter(Boolean);
    const warning = document.getElementById('botProblem');
    warning.textContent = trouble.join(' ');
    warning.hidden = trouble.length === 0;

    const button = document.getElementById('botSwitch');
    button.textContent = data.on ? 'Switch the bot off' : 'Switch the bot on';
    button.dataset.on = data.on ? 'no' : 'yes'; // what a click asks for
    document.getElementById('botProfile').href = `https://steamcommunity.com/profiles/${encodeURIComponent(data.steamId)}`;

    document.getElementById('botOpen').replaceChildren(...(data.open.length > 0
        ? data.open.map(createDeliveryRow)
        : [el('p', 'winner-meta', 'No skins to send.')]));
    const done = document.getElementById('botDone');
    done.replaceChildren();
    if (data.done.length === 0) return;
    const box = el('details', 'skin-group');
    box.append(el('summary', null, 'Latest skins delivered'));
    const rows = el('div', 'skin-rows');
    rows.append(...data.done.map(createDeliveryRow));
    box.append(rows);
    done.append(box);
}

function createDeliveryRow(delivery) {
    const row = el('div', 'winner-row');
    const info = el('div', 'winner-info');
    const name = el('a', 'winner-name', delivery.username);
    name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(delivery.steamId)}`;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.title = 'View Steam profile';
    info.append(name, el('p', 'winner-meta', `Won ${delivery.prize} ${delivery.kind === 'wheel' ? 'on the wheel' : 'in a giveaway'} on ${new Date(delivery.wonAt).toLocaleDateString()}`));

    const state = delivery.withdraw && delivery.state === 'sent' ? 'The bot takes the offer back when it is in touch next' : BOT_STATES[delivery.state];
    const ended = ['declined', 'expired', 'withdrawn', 'failed'].includes(delivery.state);
    const since = delivery.state === 'sent' ? delivery.sentAt : ended || delivery.state === 'delivered' ? delivery.endedAt : null;
    info.append(el('p', ended ? 'winner-meta warn' : 'winner-meta', `${state}${since ? ` (${timeText(since)})` : ''}.${delivery.note ? ` ${delivery.note}` : ''}`));
    row.append(info);
    if (delivery.state === 'delivered') return row;

    const actions = el('div', 'report-actions');
    const add = (label, action, question, title) => {
        const button = el('button', 'btn-small dismiss', label);
        button.type = 'button';
        button.title = title;
        button.addEventListener('click', () => changeDelivery(delivery, action, question, button));
        actions.append(button);
    };
    if (delivery.state === 'waiting') add('Don’t send', 'withdraw', null, 'Keeps the bot from sending this skin');
    if (delivery.state === 'sent' && !delivery.withdraw) {
        add('Take back', 'withdraw', `Take back the offer to ${delivery.username}?\n\nThe bot does it when it is in touch next. If ${delivery.username} accepts before that, the skin is theirs.`, 'Cancels the trade offer');
    }
    if (ended) add('Send again', 'retry', null, 'The bot sends a new offer');
    const out = ['sending', 'sent', 'held'].includes(delivery.state);
    add('Do it by hand', 'close', out
        ? `Take this skin off the bot’s list?\n\nLook at the bot’s trade offers on Steam first. If the offer to ${delivery.username} is still open there, cancel it. Otherwise the player could get the prize twice.`
        : `Take this skin off the bot’s list?\n\nThe bot won’t send it any more, so you settle the prize with ${delivery.username} yourself.`, 'Takes this skin off the bot’s list');
    row.append(actions);
    return row;
}

async function changeDelivery(delivery, action, question, button) {
    if (question && !confirm(question)) return;
    button.disabled = true;
    try {
        renderBot(await apiRequest(`/api/admin/bot/deliveries/${encodeURIComponent(delivery.id)}`, { method: 'POST', body: JSON.stringify({ action }) }));
        // The lists of winners show the same skins
        if (delivery.kind === 'wheel') loadWheelAdmin();
        else renderAdminData(await apiRequest('/api/admin/giveaway'));
    } catch (err) {
        showToast(err.message);
        button.disabled = false;
        loadBot();
    }
}

async function switchBot() {
    const button = document.getElementById('botSwitch');
    const on = button.dataset.on === 'yes';
    if (on && !confirm('Switch the prize bot on?\n\nIt then sends every won skin on its list to the winner, without asking you again.')) return;
    button.disabled = true;
    try {
        renderBot(await apiRequest('/api/admin/bot', { method: 'POST', body: JSON.stringify({ on }) }));
        showToast(on ? 'The prize bot is on.' : 'The prize bot is off. Offers that are already out stay open.');
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
    }
}

async function loadBot() {
    try {
        renderBot(await apiRequest('/api/admin/bot'));
    } catch (err) {
        showToast(err.message);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('botSwitch').addEventListener('click', switchBot);
});
