// --- ADMIN PAGE: VISITOR STATISTICS AND SIGN-INS ---
// Uses apiRequest and isSteamAvatar from main.js and el from admin.js, which calls loadTraffic()
// and loadSignIns() once the server has confirmed that this is an admin. Visits exist only as
// totals; sign-ins are kept with the account for 90 days. See the rules page.

const PAGE_NAMES = { home: 'Home', market: 'Market', giveaway: 'Giveaway', trade: 'Trading', rules: 'Rules', guide: '3-cent guide', skin: 'Skin pages', worth: 'Inventory worth', offer: 'Make an offer', wanted: 'Wanted list', invite: 'Invite and partners', wheel: 'Welcome wheel' };
const DEVICE_NAMES = { phone: 'Phone or tablet', computer: 'Computer' };
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = code => code === '??' ? 'Unknown' : countryNames.of(code);
const SVG_NS = 'http://www.w3.org/2000/svg';
let trafficData = null;
let trafficRequest = 0; // only the newest answer counts when the filters change quickly

const count = n => n.toLocaleString('en-US');
const dayLabel = (day, options) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', options);
const shortDay = day => dayLabel(day, { day: 'numeric', month: 'short' });
const fullDay = day => dayLabel(day, { weekday: 'long', day: 'numeric', month: 'long' });

async function loadTraffic() {
    const panel = document.getElementById('trafficPanel');
    const body = document.getElementById('trafficBody');
    const note = document.getElementById('trafficNote');
    const request = ++trafficRequest;
    const query = new URLSearchParams({ days: document.getElementById('trafficDays').value });
    const site = document.getElementById('trafficSite').value;
    if (site) query.set('site', site);
    panel.hidden = false;
    body.classList.add('loading'); // the old numbers stay in place, dimmed
    try {
        const data = await apiRequest(`/api/admin/traffic?${query}`);
        if (request !== trafficRequest) return;
        trafficData = data;
        renderTraffic(data);
        body.hidden = false;
        note.textContent = data.countingSince
            ? `Counting since ${dayLabel(data.countingSince, { day: 'numeric', month: 'long', year: 'numeric' })}. Your own visits are left out while you’re signed in.`
            : 'No visits counted yet. Your own visits are left out while you’re signed in.';
    } catch (err) {
        if (request === trafficRequest) note.textContent = `Could not load the statistics: ${err.message}`;
    } finally {
        if (request === trafficRequest) body.classList.remove('loading');
    }
}

function renderTraffic(data) {
    const siteSelect = document.getElementById('trafficSite');
    if (siteSelect.options.length === 1) {
        for (const site of data.sites) siteSelect.append(new Option(site.host, site.host));
    }
    const length = data.days.length;
    const today = data.days.at(-1);
    document.getElementById('trafficTiles').replaceChildren(
        statTile('Different visitors today', today.visitors === null ? '–' : count(today.visitors)),
        statTile('Visitors per day, on average', visitorsPerDay(data.days)),
        statTile('Visits today', count(today.visits)),
        statTile(`Visits, last ${length} days`, count(data.total.visits), changeSince(data, 'visits')),
        statTile(`Page views, last ${length} days`, count(data.total.views), changeSince(data, 'views')),
        statTile('Pages per visit', data.total.visits > 0 ? (data.total.views / data.total.visits).toFixed(1) : '–')
    );
    drawTrafficChart();
    renderTrafficTable(data);
    document.getElementById('trafficLists').replaceChildren(
        rankedList('Most viewed pages', 'page views', data.pages.map(p => ({ name: PAGE_NAMES[p.name] || p.name, count: p.count }))),
        rankedList('Where visitors came from', 'visits', data.sources),
        rankedList('Country', 'visits', data.countries.map(c => ({ name: countryName(c.name), count: c.count }))),
        rankedList('Device', 'visits', data.devices.map(d => ({ name: DEVICE_NAMES[d.name] || d.name, count: d.count }))),
        rankedList('Website', 'visits, all addresses', data.sites.map(s => ({ name: s.host, count: s.visits })).sort((a, b) => b.count - a.count))
    );
}

// Today isn't over yet, so it only counts while there is nothing else to go by
function visitorsPerDay(days) {
    const known = days.filter(d => d.visitors !== null);
    const used = known.length > 1 ? known.slice(0, -1) : known;
    if (used.length === 0) return '–';
    const average = used.reduce((sum, d) => sum + d.visitors, 0) / used.length;
    return average.toLocaleString('en-US', { maximumFractionDigits: average < 10 ? 1 : 0 });
}

function statTile(label, value, change) {
    const tile = el('div', 'stat-tile');
    tile.append(el('p', 'stat-label', label), el('p', 'stat-value', value));
    if (change) tile.append(change);
    return tile;
}

// "+12%, last 7 full days vs the 7 before", or nothing while there is no full earlier period.
// Today is left out, because a day that isn't over would always look like a drop.
function changeSince(data, what) {
    if (!data.previous || data.previous[what] === 0) return null;
    const percent = Math.round((data.fullDays[what] - data.previous[what]) / data.previous[what] * 100);
    const direction = percent > 0 ? 'good' : percent < 0 ? 'bad' : '';
    return el('p', `stat-change ${direction}`, `${percent > 0 ? '▲ +' : percent < 0 ? '▼ −' : ''}${Math.abs(percent)}%, last ${data.days.length} full days vs the ${data.days.length} before`);
}

// Ranked bars. One colour, because the length already says how much.
function rankedList(title, unit, rows) {
    const box = el('div', 'rank-list');
    const heading = el('h3', null, title);
    heading.append(' ', el('span', 'rank-unit', unit));
    box.append(heading);
    const top = rows.slice(0, 8);
    const rest = rows.slice(8).reduce((sum, r) => sum + r.count, 0);
    if (rest > 0) top.push({ name: `${rows.length - 8} more`, count: rest });
    const most = Math.max(...top.map(r => r.count), 1);
    if (top.every(r => r.count === 0)) {
        box.append(el('p', 'winner-meta', 'Nothing yet.'));
        return box;
    }
    const list = el('ul');
    for (const row of top) {
        const item = el('li');
        const track = el('div', 'rank-track');
        const bar = el('div', 'rank-bar');
        bar.style.width = `${row.count / most * 100}%`;
        track.append(bar);
        item.append(el('span', 'rank-name', row.name), el('span', 'rank-count', count(row.count)), track);
        list.append(item);
    }
    box.append(list);
    return box;
}

function svg(tag, attributes, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
}

// Whole numbers only: 0, half and top, with a round top above the highest day
function axisTop(highest) {
    for (let size = 1; ; size *= 10) {
        for (const step of [2, 4, 6, 8, 10]) if (step * size >= highest) return step * size;
    }
}

let shownDay = null; // position of the day the tooltip describes

function drawTrafficChart() {
    const box = document.getElementById('trafficChart');
    const width = box.clientWidth;
    if (!trafficData || width === 0) return;
    const { days } = trafficData;
    const height = 230, left = 44, right = 4, top = 22, bottom = 28;
    const plotHeight = height - top - bottom;
    const band = (width - left - right) / days.length;
    // Two bars per day, visits and visitors, closer together when many days have to fit
    const gap = band >= 9 ? 2 : band >= 6 ? 1 : 0;
    const barWidth = Math.max(1, Math.min(24, (band * 0.8 - gap) / 2));
    const highest = Math.max(...days.map(d => Math.max(d.visits, d.visitors ?? 0)));
    const max = axisTop(highest);
    const y = value => top + plotHeight * (1 - value / max);

    const chart = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    for (const tick of [0, max / 2, max]) {
        chart.append(
            svg('line', { class: tick === 0 ? 'chart-base' : 'chart-grid', x1: left, x2: width - right, y1: y(tick) + 0.5, y2: y(tick) + 0.5 }),
            svg('text', { class: 'chart-text', x: left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, count(tick))
        );
    }
    // Date labels as close together as they fit, always including today
    const every = Math.max(1, Math.ceil(62 / band));
    const peak = days.findIndex(d => Math.max(d.visits, d.visitors ?? 0) === highest);
    days.forEach((d, i) => {
        const middle = left + band * (i + 0.5);
        const bars = [['visits', d.visits, middle - gap / 2 - barWidth], ['visitors', d.visitors, middle + gap / 2]];
        for (const [series, value, x] of bars) {
            if (!value) continue; // none, or visitors were not counted yet
            const barHeight = plotHeight * value / max;
            const r = Math.min(4, barWidth / 2, barHeight);
            const base = y(0);
            chart.append(svg('path', { class: `chart-bar ${series}`, 'data-day': i,
                d: `M${x} ${base}V${base - barHeight + r}Q${x} ${base - barHeight} ${x + r} ${base - barHeight}H${x + barWidth - r}Q${x + barWidth} ${base - barHeight} ${x + barWidth} ${base - barHeight + r}V${base}Z` }));
        }
        if (highest > 0 && i === peak) {
            const overBar = middle + (d.visits === highest ? -1 : 1) * (gap + barWidth) / 2;
            chart.append(svg('text', { class: 'chart-value', x: Math.min(Math.max(overBar, left + 12), width - 14), y: y(highest) - 7, 'text-anchor': 'middle' }, count(highest)));
        }
        if ((days.length - 1 - i) % every === 0 && middle > left + 14) {
            const last = i === days.length - 1;
            chart.append(svg('text', { class: 'chart-text', x: last ? width - right : middle, y: height - 8, 'text-anchor': last ? 'end' : 'middle' }, last ? 'Today' : shortDay(d.day)));
        }
    });
    box.querySelector('svg')?.remove();
    box.prepend(chart);
    hideTrafficDay();
    box.dataset.band = band;
    box.dataset.left = left;
}

function showTrafficDay(i) {
    const box = document.getElementById('trafficChart');
    const tip = document.getElementById('trafficTip');
    const day = trafficData.days[i];
    shownDay = i;
    box.querySelectorAll('.chart-bar').forEach(bar => bar.classList.toggle('dimmed', Number(bar.dataset.day) !== i));
    const line = (series, n, word) => {
        const p = el('p', 'tip-main');
        p.append(el('span', `chart-key ${series}`), el('strong', null, count(n)), ` ${word}${n === 1 ? '' : 's'}`);
        return p;
    };
    const visits = line('visits', day.visits, 'visit');
    const people = day.visitors === null ? [] : [line('visitors', day.visitors, 'different visitor')];
    tip.replaceChildren(visits, ...people, el('p', null, `${count(day.views)} page view${day.views === 1 ? '' : 's'}`), el('p', 'tip-day', fullDay(day.day)));
    tip.hidden = false;
    const middle = Number(box.dataset.left) + Number(box.dataset.band) * (i + 0.5);
    tip.style.left = `${Math.min(Math.max(middle - tip.offsetWidth / 2, 0), box.clientWidth - tip.offsetWidth)}px`;
}

function hideTrafficDay() {
    shownDay = null;
    document.getElementById('trafficTip').hidden = true;
    document.querySelectorAll('.chart-bar.dimmed').forEach(bar => bar.classList.remove('dimmed'));
}

function renderTrafficTable(data) {
    const table = document.getElementById('trafficTable');
    table.replaceChildren(...[...data.days].reverse().map(d => {
        const row = el('tr');
        const day = el('th', null, fullDay(d.day));
        day.scope = 'row';
        row.append(day, el('td', null, d.visitors === null ? '–' : count(d.visitors)), el('td', null, count(d.visits)), el('td', null, count(d.views)));
        return row;
    }));
}

// --- SIGN-INS: which accounts signed in on which day ---
let signInRequest = 0; // only the newest answer counts, as with the visits

async function loadSignIns() {
    const body = document.getElementById('signInBody');
    const note = document.getElementById('signInNote');
    const request = ++signInRequest;
    const length = document.getElementById('signInDays').value;
    document.getElementById('signInPanel').hidden = false;
    try {
        const data = await apiRequest(`/api/admin/sign-ins?days=${length}`);
        if (request !== signInRequest) return;
        const today = data.days.find(d => d.day === data.today);
        document.getElementById('signInTiles').replaceChildren(
            statTile('Accounts signed in today', count(today ? today.accounts.length : 0)),
            statTile(`Different accounts, last ${length} days`, count(data.differentAccounts)),
            statTile(`Sign-ins, last ${length} days`, count(data.signIns))
        );
        document.getElementById('signInList').replaceChildren(...(data.days.length > 0
            ? data.days.map((d, i) => signInDay(d, i === 0))
            : [el('p', 'winner-meta', `Nobody signed in during the last ${length} days.`)]));
        body.hidden = false;
        note.textContent = 'Only you can see this list. Your own sign-ins are left out.';
    } catch (err) {
        if (request === signInRequest) note.textContent = `Could not load the sign-ins: ${err.message}`;
    }
}

// One day, folded up except for the newest
function signInDay({ day, accounts }, open) {
    const box = el('details', 'skin-group');
    box.open = open;
    box.append(el('summary', null, `${fullDay(day)}: ${count(accounts.length)} account${accounts.length === 1 ? '' : 's'}`));
    const rows = el('div', 'skin-rows');
    rows.append(...accounts.map(signInRow));
    box.append(rows);
    return box;
}

function signInRow(account) {
    const row = el('div', 'winner-row');
    if (isSteamAvatar(account.avatar)) {
        const avatar = el('img');
        avatar.src = account.avatar;
        avatar.alt = '';
        avatar.width = 48;
        avatar.height = 48;
        row.append(avatar);
    }
    const info = el('div', 'winner-info');
    const name = el('a', 'winner-name', account.username);
    name.href = `https://steamcommunity.com/profiles/${encodeURIComponent(account.steamId)}`;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.title = 'View Steam profile';
    const time = new Date(account.lastAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    info.append(name, el('p', 'winner-meta', account.count === 1
        ? `Signed in at ${time}`
        : `Signed in ${count(account.count)} times, last at ${time}`));
    row.append(info);
    return row;
}

document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('trafficChart');
    if (!box) return;
    document.getElementById('signInDays').addEventListener('change', loadSignIns);
    for (const id of ['trafficDays', 'trafficSite']) document.getElementById(id).addEventListener('change', loadTraffic);

    // Anywhere above or below a day counts as pointing at it, not just its bar
    const dayAt = e => {
        const i = Math.floor((e.clientX - box.getBoundingClientRect().left - Number(box.dataset.left)) / Number(box.dataset.band));
        return trafficData && i >= 0 ? Math.min(i, trafficData.days.length - 1) : null;
    };
    const point = e => { const i = dayAt(e); if (i === null) hideTrafficDay(); else if (i !== shownDay) showTrafficDay(i); };
    box.addEventListener('pointermove', point);
    box.addEventListener('pointerdown', point);
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideTrafficDay(); });
    // One stop for the Tab key; the arrow keys walk through the days
    box.addEventListener('focus', () => { if (trafficData && shownDay === null) showTrafficDay(trafficData.days.length - 1); });
    box.addEventListener('blur', hideTrafficDay);
    box.addEventListener('keydown', e => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step || !trafficData) return;
        e.preventDefault();
        const last = trafficData.days.length - 1;
        showTrafficDay(Math.min(Math.max((shownDay ?? last) + step, 0), last));
    });
    new ResizeObserver(drawTrafficChart).observe(box);
});
