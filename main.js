const BACKEND_URL = 'https://pd2hub-backend.onrender.com';

// Only Steam's own avatar server is trusted as an image source for profile pictures
function isSteamAvatar(url) {
    return typeof url === 'string' && url.startsWith('https://avatars.steamstatic.com/');
}

// --- THEME MANAGEMENT ---
// theme.js has already picked the theme; this wires up the button that changes it
function initTheme() {
    const themeBtn = document.getElementById('themeToggleBtn');
    if (!themeBtn) return;
    const root = document.documentElement;
    const label = () => {
        const text = `Switch to ${root.dataset.theme === 'light' ? 'dark' : 'light'} theme`;
        themeBtn.setAttribute('aria-label', text);
        themeBtn.title = text;
    };
    label();
    themeBtn.addEventListener('click', () => {
        root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
        try { localStorage.setItem('theme', root.dataset.theme); } catch {}
        label();
    });
}

// --- NAVIGATION TOGGLE ---
function initNavToggle() {
    const navToggle = document.getElementById('navToggle');
    const navLinks = document.getElementById('navLinks');

    if (navToggle && navLinks) {
        navToggle.setAttribute('aria-expanded', 'false');
        navToggle.setAttribute('aria-controls', 'navLinks');
        navToggle.addEventListener('click', () => {
            const open = navLinks.classList.toggle('active');
            navToggle.setAttribute('aria-expanded', String(open));
        });
        // An open list inside the menu closes first (see initNavMenu)
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !navLinks.classList.contains('active') || navLinks.querySelector('.nav-menu:not([hidden])')) return;
            navLinks.classList.remove('active');
            navToggle.setAttribute('aria-expanded', 'false');
            navToggle.focus();
        });
    }
}

// The Market, Trading and Rewards buttons in the menu open a list. Without JavaScript they stay
// normal links. Add an entry here to show it on every page.
const MARKET_MENU = [
    ['market.html#browse', 'Browse skins'],
    ['market.html#sell', 'List your skins'],
    ['market.html#mine', 'My listings'],
    ['wanted.html', 'Wanted list'],
    ['skins.html', 'Skin prices'],
    ['worth.html', 'What are my skins worth?'],
    ['rules.html#market-rules', 'Market rules']
];
const TRADING_MENU = [
    ['trade.html#where', 'Where to trade'],
    ['trade.html#metal', 'TF2 metal calculator'],
    ['sell-cheap-payday-2-skins.html', 'Sell 3-cent skins'],
    ['trade.html#safety', 'Trade safely']
];
const REWARDS_MENU = [
    ['giveaway.html', 'Current giveaway'],
    ['wheel.html', 'Welcome wheel'],
    ['rules.html#giveaway-rules', 'Giveaway rules']
];

function initNavMenu(page, entries) {
    const link = document.querySelector(`#navLinks a[href="${page}.html"]`);
    if (!link) return;
    const group = document.createElement('div');
    group.className = 'nav-group';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = link.textContent;
    button.className = link.className;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `${page}Menu`);
    const list = document.createElement('div');
    list.id = `${page}Menu`;
    list.className = 'nav-menu';
    list.hidden = true;
    const here = window.location.pathname.split('/').pop();
    list.append(...entries.map(([href, label]) => {
        const a = document.createElement('a');
        a.href = href;
        a.textContent = label;
        if (href === here) a.setAttribute('aria-current', 'page');
        return a;
    }));
    group.append(button, list);
    link.replaceWith(group);

    const setOpen = open => {
        list.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', () => setOpen(list.hidden));
    // An entry on the page that is already open only scrolls, so put the menu away
    list.addEventListener('click', event => {
        if (!event.target.closest('a')) return;
        setOpen(false);
        document.getElementById('navLinks').classList.remove('active');
        document.getElementById('navToggle')?.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('click', event => { if (!group.contains(event.target)) setOpen(false); });
    group.addEventListener('focusout', event => { if (event.relatedTarget && !group.contains(event.relatedTarget)) setOpen(false); });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || list.hidden) return;
        setOpen(false);
        button.focus();
    });
}

// --- THE KEYBOARD'S PLACE ON THE PAGE ---
// When a button switches off or goes away after it was pressed, the browser forgets where the keyboard
// was, and people who don't use a mouse start at the top of the page again. holdFocus remembers
// whether the keyboard was in `box`; the function it returns moves it to `target`, but only if it was
// really lost, so nobody is pulled away from something else.
function focusOn(target) {
    if (!target) return;
    if (!target.matches('a, button, input, select')) {
        target.tabIndex = -1;
        target.classList.add('focus-stop');
    }
    target.focus({ preventScroll: true });
}

function holdFocus(box) {
    const had = box.contains(document.activeElement);
    return target => {
        const now = document.activeElement;
        const lost = !now || now === document.body || now.disabled || (now.checkVisibility ? !now.checkVisibility() : now.closest('[hidden]'));
        if (had && lost) focusOn(target);
    };
}

// --- TOAST NOTIFICATIONS ---
let toastTimer = null;
function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, Math.max(3000, String(message).length * 60)); // longer messages stay long enough to be read
}

// --- STEAM AUTHENTICATION ---

// Reads the middle part of the login token (the user info). Only the backend can verify it.
function decodeTokenPayload(token) {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
}

// A random value made before sign-in and checked after it. It lives only in this
// tab's sessionStorage, so a sign-in link crafted by someone else (to log a visitor
// into the attacker's account) can't contain it and is ignored.
const LOGIN_STATE_KEY = 'pd2_login_state';

function getLoginState() {
    let state = null;
    try { state = sessionStorage.getItem(LOGIN_STATE_KEY); } catch {}
    if (!state) {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        state = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        try { sessionStorage.setItem(LOGIN_STATE_KEY, state); } catch {}
    }
    return state;
}

// After Steam login, the backend sends us back to page.html#token=...&state=...
function processSteamLogin() {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const token = hashParams.get('token');
    if (!token) return;
    // Never leave the token in the address bar, whatever happens next
    window.history.replaceState({}, document.title, window.location.pathname);

    let expected = null;
    try { expected = sessionStorage.getItem(LOGIN_STATE_KEY); } catch {}
    if (!expected || hashParams.get('state') !== expected) {
        showToast('That sign-in link did not start on this page, so it was ignored. Please use the Sign in button.');
        return;
    }
    try { sessionStorage.removeItem(LOGIN_STATE_KEY); } catch {}

    try {
        const payload = decodeTokenPayload(token);
        if (!/^\d{17}$/.test(String(payload.steamId)) || !payload.exp) throw new Error('Unexpected token contents');
        const userObj = {
            token,
            steamId: payload.steamId,
            username: String(payload.username || 'Steam user').slice(0, 64),
            avatar: isSteamAvatar(payload.avatar) ? payload.avatar : '',
            expiresAt: payload.exp * 1000
        };
        localStorage.setItem('steam_user', JSON.stringify(userObj));
    } catch (err) {
        console.error('Could not read login token', err);
    }
}

// Returns the signed-in user, or null if not signed in or the login expired
let loginExpired = false;
function getSavedUser() {
    let raw = null;
    try {
        raw = localStorage.getItem('steam_user');
        const user = JSON.parse(raw);
        if (user && user.token && user.expiresAt > Date.now()) return user;
    } catch {
        // Corrupt value, fall through and clear it
    }
    if (raw) loginExpired = true;
    localStorage.removeItem('steam_user');
    return null;
}

// The code in a friend's invite link (invite.html?by=...), or '' on any other page
function invitedBy() {
    if (!/\/invite(\.html)?$/.test(window.location.pathname)) return '';
    const code = new URLSearchParams(window.location.search).get('by') || '';
    return /^[a-z0-9]{8}$/.test(code) ? code : '';
}

// Sends every "Sign in through Steam" button straight to Steam. Steam returns the
// visitor to this site's login.html, so Steam's sign-in page names this website
// (not the backend). login.html then returns them to the current page.
//
// On a friend's invite link the friend's code travels along in the return address, so nothing
// about it has to be stored in the browser. After signing in, the visitor lands on the market.
function initSteamLoginLink() {
    const buttons = document.querySelectorAll('.steam-login-btn');
    if (buttons.length === 0) return;
    // baseURI, because the skin pages lie in a folder of their own
    const siteBase = new URL('.', document.baseURI).href;
    const page = window.location.href.split(/[?#]/)[0].slice(siteBase.length).replace('.html', '') || 'index';
    const invite = invitedBy();
    const returnTo = `${siteBase}login.html?page=${encodeURIComponent(invite ? 'market' : page)}&state=${getLoginState()}`
        + (invite ? `&invite=${invite}` : '');
    const query = new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'checkid_setup',
        'openid.return_to': returnTo,
        'openid.realm': siteBase,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
        'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });
    for (const button of buttons) button.href = `https://steamcommunity.com/openid/login?${query}`;
}

let shownLogin = null; // the login token this page was drawn for
function renderSteamUserBadge() {
    const savedUser = getSavedUser();
    shownLogin = savedUser?.token || null;
    const authContainer = document.getElementById('navAuthContainer');
    const themeBtn = document.getElementById('themeToggleBtn');
    const usernameInput = document.getElementById('username');

    if (savedUser && usernameInput) {
        usernameInput.value = savedUser.username;
        usernameInput.readOnly = true;
    }

    if (savedUser && authContainer) {
        const badge = document.createElement('div');
        badge.className = 'user-badge';

        if (isSteamAvatar(savedUser.avatar)) {
            const img = document.createElement('img');
            img.src = savedUser.avatar;
            img.width = 30;
            img.height = 30;
            img.alt = '';
            badge.append(img);
        }

        const name = document.createElement('span');
        name.textContent = savedUser.username;
        name.title = savedUser.username;
        badge.append(name);

        const logoutBtn = document.createElement('button');
        logoutBtn.type = 'button';
        logoutBtn.textContent = 'Log out';
        logoutBtn.title = 'Logs you out on every device';
        logoutBtn.addEventListener('click', logoutSteam);
        badge.append(logoutBtn);

        authContainer.replaceChildren(badge);
        if (themeBtn) authContainer.appendChild(themeBtn);
    }
}

// The Back button can bring back a page exactly as it was left, from before a sign-in or a logout
window.addEventListener('pageshow', event => {
    if (event.persisted && (getSavedUser()?.token || null) !== shownLogin) window.location.reload();
});

// Forgets the login on this device, and has the server end it on every other device too
const LOGOUT_WAIT_MS = 15000; // the free server may have to wake up first
async function logoutSteam(event) {
    const button = event.currentTarget;
    const user = getSavedUser();
    localStorage.removeItem('steam_user');
    if (user) {
        button.disabled = true;
        button.textContent = 'Logging out…';
        const ended = await Promise.race([
            // 401: the login had already ended. keepalive: still sent if the visitor leaves the page.
            fetch(`${BACKEND_URL}/auth/logout`, { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${user.token}` } })
                .then(response => response.ok || response.status === 401, () => false),
            new Promise(resolve => setTimeout(resolve, LOGOUT_WAIT_MS, false))
        ]);
        if (!ended) {
            showToast('Logged out here. The server did not answer, so other devices may still be logged in.');
            await new Promise(resolve => setTimeout(resolve, 4000));
        }
    }
    window.location.reload();
}

// --- LOADING PLACEHOLDERS ---
// Grey placeholder tiles shown while an inventory loads, so the grid never looks stuck
// (most noticeable while the free server wakes up)
function showSkeletonTiles(grid, count = 12) {
    if (!grid) return;
    const tiles = Array.from({ length: count }, () => {
        const tile = document.createElement('div');
        tile.className = 'inv-tile inv-skeleton';
        tile.setAttribute('aria-hidden', 'true');
        const img = document.createElement('div');
        img.className = 'sk-img';
        const line = document.createElement('div');
        line.className = 'sk-line';
        const short = document.createElement('div');
        short.className = 'sk-line short';
        tile.append(img, line, short);
        return tile;
    });
    grid.replaceChildren(...tiles);
    grid.style.display = 'grid';
    grid.setAttribute('aria-busy', 'true');
}

function clearSkeletonTiles(grid) {
    if (!grid) return;
    grid.querySelectorAll('.inv-skeleton').forEach(tile => tile.remove());
    grid.removeAttribute('aria-busy');
    if (grid.children.length === 0) grid.style.display = 'none';
}

// --- BACKEND REQUESTS ---

// On the free plan the server sleeps while nobody uses it, and then needs up to a minute to start
const SERVER_SLOW_MS = 3500;
const SERVER_WAKING = 'Waking the server. This can take up to a minute.';
const SERVER_AWAY = 'Could not reach the server. Please try again in a minute.';
const RETRY_WAITS_MS = [8000, 15000, 30000, 60000];

// Loads something a page can't do without. If the server is away, it asks again by itself a few times,
// but not if the server said no, for example because of too many requests. onFail(error, again) is
// called after every failed try; `again` says whether another one follows. Returns null after the last.
async function keepTrying(load, onFail = () => {}) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await load();
        } catch (err) {
            const again = (err.status === 0 || err.status >= 500) && attempt < RETRY_WAITS_MS.length;
            onFail(err, again);
            if (!again) return null;
            await new Promise(resolve => setTimeout(resolve, RETRY_WAITS_MS[attempt]));
        }
    }
}
const failText = (err, again) => (again ? 'The server did not answer. Trying again…' : err.message);

// Calls the backend with the login token attached. Throws an Error with the server's message on failure.
// Its `status` is the server's answer, or 0 if there was none.
async function apiRequest(path, options = {}) {
    const user = getSavedUser();
    const headers = { ...(options.headers || {}) };
    if (options.body) headers['Content-Type'] = 'application/json';
    if (user) headers.Authorization = `Bearer ${user.token}`;

    let response;
    try {
        response = await fetch(`${BACKEND_URL}${path}`, { ...options, headers });
    } catch (err) {
        console.error(err);
        throw Object.assign(new Error(SERVER_AWAY), { status: 0 });
    }

    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
        localStorage.removeItem('steam_user');
        if (user || loginExpired) handleExpiredSession();
    }
    if (!response.ok) {
        throw Object.assign(new Error(data.error || SERVER_AWAY), { status: response.status });
    }
    return data;
}

// The login ran out while the page was open: say so, then reload so the page
// shows the signed-out view (sign-in button back, owner-only buttons gone)
let sessionExpiryHandled = false;
function handleExpiredSession() {
    if (sessionExpiryHandled) return;
    sessionExpiryHandled = true;
    showToast('Your login expired. Please sign in with Steam again.');
    setTimeout(() => window.location.reload(), 2500);
}

// --- SIGNED-IN USER DATA (fetched once per page, shared by several features) ---
let mePromise = null;
function loadMe() {
    if (!getSavedUser()) return Promise.resolve(null);
    if (!mePromise) {
        // Without an answer, whoever needs it next asks again
        mePromise = keepTrying(() => apiRequest('/api/me')).then(me => {
            if (!me) mePromise = null;
            return me;
        });
    }
    return mePromise;
}

// Steam never exposes the trade token through any API, so it must be pasted once.
// After that, the server remembers it and we fill it in automatically.
const TRADE_LINK_FIELDS = ['tradelink', 'sellerTradeLink', 'wheelTradeLink', 'wantedTradeLink'];
const tradeLinkInputs = () => TRADE_LINK_FIELDS.map(id => document.getElementById(id)).filter(Boolean);
let savedTradeLink = null;

async function prefillTradeLink() {
    if (tradeLinkInputs().length === 0) return;
    const me = await loadMe();
    if (!me?.tradeLink) return;
    savedTradeLink ??= me.tradeLink;
    for (const input of tradeLinkInputs()) {
        if (!input.value) input.value = savedTradeLink;
    }
}

// Why a trade URL can't be used, or null if it looks right. The server checks it again.
function tradeLinkProblem(link, steamId) {
    const match = /^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=(\d+)&token=[\w-]+$/.exec(link);
    if (!match) return 'That is not a Steam trade URL. Copy the whole link from your Steam trade settings.';
    if (BigInt(match[1]) + 76561197960265728n !== BigInt(steamId)) return 'That trade URL belongs to a different Steam account.';
    return null;
}

// Saves the trade URL to the visitor's account as soon as a complete one is in the field.
// Steam's tokens are 8 characters long, so a half-typed link is never saved.
async function autoSaveTradeLink(input, note) {
    const link = input.value.trim();
    const user = getSavedUser();
    note.textContent = '';
    if (!user || link === savedTradeLink || !/&token=[\w-]{8}$/.test(link)) return;
    const problem = tradeLinkProblem(link, user.steamId);
    if (problem) {
        note.textContent = problem;
        return;
    }
    const previous = savedTradeLink;
    savedTradeLink = link;
    // Every form on the page holds the same link, so none can send an older one
    for (const other of tradeLinkInputs()) {
        if (other === input || other.value.trim() === link) continue;
        other.value = link;
        other.dispatchEvent(new Event('input'));
    }
    try {
        await apiRequest('/api/me/trade-link', { method: 'POST', body: JSON.stringify({ tradeLink: link }) });
        if (input.value.trim() === link) note.textContent = 'Trade URL saved. You won’t have to enter it again.';
        document.dispatchEvent(new Event('tradelinksaved'));
    } catch {
        if (savedTradeLink === link) savedTradeLink = previous; // typing it again tries again
        if (input.value.trim() === link) note.textContent = 'Could not save the trade URL yet. It will be saved when you submit the form.';
    }
}

function initTradeLinkSaving() {
    for (const input of tradeLinkInputs()) {
        const note = document.createElement('p');
        note.className = 'form-help';
        note.setAttribute('role', 'status');
        input.after(note);
        input.addEventListener('input', () => autoSaveTradeLink(input, note));
    }
}

// Admins get extra nav links; everyone else never sees them. The server knows the name of the second one.
async function renderAdminNavLink() {
    const me = await loadMe();
    const navLinks = document.getElementById('navLinks');
    if (!me?.isAdmin || !navLinks || navLinks.querySelector('a[href="admin.html"]')) return;
    for (const [page, name] of [['admin.html', 'Admin'], ['private.html', me.privatePage]]) {
        if (!name) continue;
        const a = document.createElement('a');
        a.href = page;
        a.textContent = name;
        if (window.location.pathname.endsWith(page)) a.className = 'active';
        navLinks.append(a);
    }
}

// --- WELCOME WHEEL NOTICE ---
// A small label at the bottom of the page for visitors who still have something to do on the
// welcome wheel (wheel.html). Closing it hides it in this browser until there is something new to say.
const WHEEL_NOTICES = {
    guest: ['Spin and win a prize', 'Sign in for one free spin on the welcome wheel.'],
    spin: ['You have a free spin', 'Every spin on the welcome wheel wins a prize.'],
    claim: ['Your skin is waiting', 'Enter your trade URL, so we can send it to you.']
};
const WHEEL_NOTICE_KEY = 'wheel_notice_closed';
const WHEEL_NOTICE_OPEN_MS = 6000;

async function showWheelNotice() {
    // Not on the page of the wheel itself, and not on a friend's invite link: that friend is only
    // counted for people who sign in there
    if (/\/(wheel|admin)(\.html)?$/.test(window.location.pathname) || invitedBy() || !document.getElementById('navLinks')) return;
    let closed = null;
    try { closed = localStorage.getItem(WHEEL_NOTICE_KEY); } catch {}
    if (closed === 'guest' && !getSavedUser()) return;
    let kind = null;
    try {
        if (getSavedUser()) kind = (await loadMe())?.wheel;
        else if ((await apiRequest('/api/wheel')).prizes.length > 0) kind = 'guest';
    } catch {} // the server did not answer: no notice
    if (!Object.hasOwn(WHEEL_NOTICES, kind || '') || closed === kind) return;

    const [title, text] = WHEEL_NOTICES[kind];
    const card = document.createElement('aside');
    card.className = 'wheel-notice';
    card.setAttribute('aria-label', 'Welcome wheel');
    const link = document.createElement('a');
    link.className = 'wheel-notice-link';
    link.href = 'wheel.html';
    link.title = text;
    const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    picture.setAttribute('viewBox', '0 0 32 32');
    picture.setAttribute('aria-hidden', 'true');
    const lines = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    lines.setAttribute('d', 'M16 5A12 12 0 1 1 15.9 5ZM16 14V5M19 17H28M16 20V29M13 17H4M13 17A3 3 0 1 1 13 17.1M13 1H19L16 7Z');
    picture.append(lines);
    const words = document.createElement('span');
    words.className = 'wheel-notice-words';
    words.textContent = title;
    link.append(picture, words);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'wheel-notice-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', () => {
        try { localStorage.setItem(WHEEL_NOTICE_KEY, kind); } catch {}
        const giveBack = holdFocus(card);
        card.remove();
        giveBack(document.getElementById('main'));
    });
    card.append(link, close);
    document.body.append(card);

    // It soon folds up, so it doesn't cover the page. A skin that still needs a trade URL stays readable.
    if (kind === 'claim') return;
    const fold = () => card.classList.add('folded');
    if (window.matchMedia('(max-width: 640px)').matches) return fold(); // it would lie on buttons there
    setTimeout(fold, WHEEL_NOTICE_OPEN_MS);
    window.addEventListener('scroll', fold, { once: true, passive: true });
}

// No running giveaway: say so and take the entry form away
function markGiveawayClosed() {
    const prizeEl = document.getElementById('prizeName');
    if (prizeEl) prizeEl.textContent = 'No giveaway running right now';
    const metaEl = document.getElementById('prizeMeta');
    if (metaEl) {
        metaEl.textContent = 'The next round will show up on this page.';
        metaEl.style.display = 'block';
    }
    const form = document.getElementById('giveawayForm');
    if (!form) return;
    form.dataset.closed = '1';
    form.hidden = true;
    document.getElementById('giveawayArea')?.classList.add('closed');
}

// Giveaway page: show a friendly "you're in" state instead of letting the user
// discover via an error that they already entered
function markGiveawayEntered() {
    const tradeInput = document.getElementById('tradelink');
    if (!tradeInput) return;
    if (tradeInput.closest('form')?.dataset.closed === '1') return;
    const btn = tradeInput.closest('form')?.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = 'You’re in. Good luck!';
    document.dispatchEvent(new Event('giveawayentered'));
    tradeInput.disabled = true;
}

async function renderGiveawayEntryState() {
    if (!document.getElementById('tradelink') || document.getElementById('sellerTradeLink')) return;
    const me = await loadMe();
    if (me?.enteredGiveaway) markGiveawayEntered();
}

function centsToUsd(cents) {
    return '$' + (cents / 100).toFixed(2);
}

// --- STEAM'S FEES ---
// Steam adds 5% and the publisher adds 10% on top of what the seller gets, each rounded down but at
// least one cent (the rule from sell-cheap-payday-2-skins.html). All amounts are whole cents.
const steamFee = kept => Math.max(1, Math.floor(kept / 20));
const publisherFee = kept => Math.max(1, Math.floor(kept / 10));

// The most a seller can keep when the buyer pays this much. A few prices can't be split exactly;
// the cent that is left over goes to Steam.
function splitPrice(paid) {
    let kept = Math.ceil(paid / 1.15) + 2;
    while (kept > 0 && kept + steamFee(kept) + publisherFee(kept) > paid) kept--;
    const publisher = publisherFee(kept);
    return { kept, publisher, steam: paid - kept - publisher };
}

// --- TF2 METAL ---
// Metal prices are counted in scrap: 3 scrap = 1 reclaimed, 9 scrap = 1 refined
function metalText(scrap) {
    return [
        [Math.floor(scrap / 9), 'refined'],
        [Math.floor(scrap % 9 / 3), 'reclaimed'],
        [scrap % 3, 'scrap']
    ].filter(([n]) => n > 0).map(([n, name]) => `${n.toLocaleString('en-US')} ${name}`).join(', ');
}

// Metal can be worth a fraction of a cent, so small amounts get a third decimal
function metalValueText(cents) {
    return 'about ' + (cents / 100).toLocaleString('en-US',
        { style: 'currency', currency: 'USD', maximumFractionDigits: cents < 10 ? 3 : 2 });
}

// --- SKIN PICTURES ---
// Steam has two pictures of most skins: a small one that always works, and one about three
// times larger. The large one is used where there is one (class "sharp"; it has narrower
// margins), and the small one takes over if it can't be loaded. Returns null without a picture.
// Steam moved these pictures. The old address, which older listings and prizes still have, only sends
// the browser on to the new one, so the new one is used straight away.
// `size`, such as 256x128, asks Steam for a smaller copy of the large picture, for places where it is tiny.
const SKIN_PICTURES = 'https://community.steamstatic.com/economy/image/';
const OLD_SKIN_PICTURES = 'https://community.cloudflare.steamstatic.com/economy/image/';
const isSkinPicture = url => typeof url === 'string' && (url.startsWith(SKIN_PICTURES) || url.startsWith(OLD_SKIN_PICTURES));
const skinAddress = url => url.replace(OLD_SKIN_PICTURES, SKIN_PICTURES);
function skinImage(small, large, size) {
    if (!isSkinPicture(small)) return null;
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (isSkinPicture(large)) {
        img.className = 'sharp';
        img.addEventListener('error', () => {
            img.classList.remove('sharp');
            img.src = skinAddress(small);
        }, { once: true });
        img.src = skinAddress(large) + (size ? `/${size}` : '');
    } else {
        img.src = skinAddress(small);
    }
    return img;
}

// --- PRIZES IN THE VAULT (home and giveaway page) ---
// Shows up to six prizes behind the door; with more, the last place says how many are left
const VAULT_PLACES = 6;
function fillVault(inside, giveaway) {
    const prizes = Array.isArray(giveaway.prizes) ? giveaway.prizes : [{ image: giveaway.prizeImage }];
    const pictures = prizes.map(p => skinImage(p.image, p.imageLarge, prizes.length > 1 ? '256x128' : undefined)).filter(Boolean);
    const shown = pictures.length > VAULT_PLACES ? pictures.slice(0, VAULT_PLACES - 1) : pictures;
    const items = [...shown];
    if (shown.length < pictures.length) {
        const more = document.createElement('span');
        more.className = 'vault-more';
        more.textContent = `+${pictures.length - shown.length}`;
        items.push(more);
    }
    inside.dataset.count = items.length;
    inside.replaceChildren(...items);
    if (items.length === 0) inside.textContent = '?'; // a prize without a picture
}

// --- GIVEAWAY INFO (giveaway page only) ---
// A round stays on the page after its end until the admin starts or closes one
function endedRoundText(data) {
    if (data.totalEntries === 0) return 'This round has ended. Nobody entered this time.';
    const several = data.winnerCount > 1;
    const drawn = data.lastWinner && data.startedAt && new Date(data.lastWinner.drawnAt) >= new Date(data.startedAt);
    if (drawn) return `This round has ended. The ${several ? 'winners have' : 'winner has'} been drawn.`;
    return `This round has ended. ${several ? 'Winners' : 'Winner'} incoming!`;
}

// A round that ended without a single entry has no winners to wait for. Until the admin starts the next
// one, visitors see it like no round at all.
function withoutEmptyRound(data) {
    const nobodyCame = data.endsAt && new Date(data.endsAt) <= new Date() && data.totalEntries === 0;
    return nobodyCame ? { ...data, active: false, endsAt: null, prizes: null } : data;
}

// Says how many people win, next to the prize and in the "How it works" steps
function showWinnerCount(data, prizeCount) {
    const several = data.winnerCount > 1;
    const step = document.getElementById('stepWinner');
    const stepPrize = document.getElementById('stepPrize');
    if (step) step.textContent = several ? `${data.winnerCount} winners are drawn at random` : 'A winner is drawn at random';
    if (stepPrize) {
        stepPrize.textContent = several ? 'Each one gets one prize, as a normal Steam trade offer.'
            : prizeCount > 1 ? 'All prizes go to one person, as a normal Steam trade offer.'
            : 'The prize arrives as a normal Steam trade offer.';
    }
    const metaEl = document.getElementById('prizeMeta');
    if (metaEl && prizeCount > 1) {
        metaEl.textContent = several ? `${prizeCount} prizes for ${data.winnerCount} winners, one each` : `${prizeCount} prizes for one winner`;
        metaEl.style.display = 'block';
    }
}

let countdownTimer = null;
let giveawayShown = false; // an answer is on the page: a failed refresh must not wipe it out
let giveawayRequest = 0;   // only the newest one counts
async function loadGiveawayInfo() {
    const prizeEl = document.getElementById('prizeName');
    if (!prizeEl) return;
    const metaEl = document.getElementById('prizeMeta');
    const say = text => {
        metaEl.textContent = text;
        metaEl.style.display = text ? 'block' : 'none';
    };
    const request = ++giveawayRequest;
    const slow = setTimeout(() => { if (!giveawayShown) say(SERVER_WAKING); }, SERVER_SLOW_MS);
    const load = async () => (request === giveawayRequest ? apiRequest('/api/giveaway').finally(() => clearTimeout(slow)) : null);
    const data = await keepTrying(load, (err, again) => {
        if (giveawayShown || request !== giveawayRequest) return;
        document.dispatchEvent(new CustomEvent('giveawayinfo', { detail: null }));
        // Never leave a made-up prize on screen when the server can't be reached
        prizeEl.textContent = 'Could not load the giveaway';
        say(failText(err, again));
    });
    if (!data || request !== giveawayRequest) return;
    if (!giveawayShown) say('');
    giveawayShown = true;
    showGiveaway(withoutEmptyRound(data), prizeEl);
}

function showGiveaway(data, prizeEl) {
    // Runs after the texts below are in place, whichever way this function ends
    queueMicrotask(() => document.dispatchEvent(new CustomEvent('giveawayinfo', { detail: data })));

    if (data.active === false) {
        markGiveawayClosed();
        return;
    }

    const imgEl = document.getElementById('prizeImage');
    const metaEl = document.getElementById('prizeMeta');
    const poolEl = document.getElementById('prizePool');

    if (Array.isArray(data.prizes) && data.prizes.length > 1 && poolEl) {
        // Several prizes: show the pool as a list
        const total = data.prizes.reduce((sum, p) => sum + (p.quantity || 1), 0);
        prizeEl.textContent = data.titleCustom ? data.prizeName : `Prize pool: ${total} items`;
        poolEl.replaceChildren(...data.prizes.map(p => {
            const row = document.createElement('div');
            row.className = 'prize-row';
            if (typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color)) row.style.setProperty('--rarity-color', p.color);
            const picture = skinImage(p.image, p.imageLarge);
            if (picture) row.append(picture);
            const info = document.createElement('div');
            const name = document.createElement('div');
            name.textContent = p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name;
            name.className = 'inv-name';
            info.append(name);
            const parts = [p.condition, p.rarity, p.statBoost ? 'Stat Boost' : null,
                p.steamPriceCents > 0 ? `~${centsToUsd(p.steamPriceCents)} on Steam` : null].filter(Boolean);
            if (parts.length) {
                const meta = document.createElement('div');
                meta.textContent = parts.join(' · ');
                meta.className = 'inv-meta';
                info.append(meta);
            }
            row.append(info);
            return row;
        }));
        const knownValue = data.prizes.reduce((sum, p) =>
            sum + (p.steamPriceCents > 0 ? p.steamPriceCents * (p.quantity || 1) : 0), 0);
        if (knownValue > 0) {
            const totalRow = document.createElement('div');
            totalRow.textContent = `Combined Steam value: ~${centsToUsd(knownValue)}`;
            totalRow.className = 'prize-total';
            poolEl.append(totalRow);
        }
        poolEl.style.display = 'grid';
    } else {
        // Single prize (or free text)
        prizeEl.textContent = data.prizeName;
        if (imgEl && isSkinPicture(data.prizeImage)) {
            imgEl.src = skinAddress(data.prizeImage);
            imgEl.style.display = 'block';
        }
        const singleSteam = data.prizes?.[0]?.steamPriceCents;
        const metaParts = [data.prizeCondition, data.prizeRarity, data.prizeStatBoost ? 'Stat Boost' : null,
            singleSteam > 0 ? `~${centsToUsd(singleSteam * (data.prizes[0].quantity || 1))} on Steam` : null].filter(Boolean);
        // Custom title over a single skin: keep the skin's own name visible too
        if (data.titleCustom && data.prizes?.[0]) {
            const p = data.prizes[0];
            metaParts.unshift(p.quantity > 1 ? `${p.name} ×${p.quantity}` : p.name);
        }
        if (metaEl && metaParts.length) {
            metaEl.textContent = metaParts.join(' · ');
            metaEl.style.display = 'block';
        }
    }
    showWinnerCount(data, (data.prizes || []).reduce((sum, p) => sum + (p.quantity || 1), 0));
    const lastEl = document.getElementById('lastWinner');
    if (lastEl && data.lastWinner) {
        lastEl.replaceChildren();
        if (isSteamAvatar(data.lastWinner.avatar)) {
            const av = document.createElement('img');
            av.src = data.lastWinner.avatar;
            av.alt = '';
            av.width = 22;
            av.height = 22;
            av.className = 'winner-avatar';
            lastEl.append(av);
        }
        lastEl.append(`Last winner: ${data.lastWinner.username}`
            + (data.lastWinner.prize ? `, won ${data.lastWinner.prize}` : '')
            + ` (${new Date(data.lastWinner.drawnAt).toLocaleDateString()})`);
        lastEl.style.display = 'block';
    }
    const endsEl = document.getElementById('giveawayEnds');
    if (endsEl && data.endsAt) {
        const renderCountdown = () => {
            const ms = new Date(data.endsAt).getTime() - Date.now();
            if (ms <= 0) {
                endsEl.textContent = endedRoundText(data);
                const tradeInput = document.getElementById('tradelink');
                const btn = tradeInput?.closest('form')?.querySelector('button[type="submit"]');
                if (tradeInput) tradeInput.disabled = true;
                if (btn && !btn.disabled) {
                    btn.disabled = true;
                    btn.textContent = 'Round ended';
                }
                return true;
            }
            const d = Math.floor(ms / 86400000);
            const h = Math.floor(ms / 3600000) % 24;
            const m = Math.floor(ms / 60000) % 60;
            endsEl.textContent = `Ends in ${d > 0 ? d + 'd ' : ''}${h}h ${m}m`;
            return false;
        };
        endsEl.style.display = 'block';
        clearInterval(countdownTimer);
        if (!renderCountdown()) {
            countdownTimer = setInterval(() => {
                if (!renderCountdown()) return;
                clearInterval(countdownTimer);
                loadGiveawayInfo(); // the entries may have changed since the page was opened
            }, 60000);
        }
    }
    const countEl = document.getElementById('giveawayEntryCount');
    if (countEl) {
        const ended = data.endsAt && new Date(data.endsAt) <= new Date();
        const heisters = data.totalEntries === 1 ? '1 heister' : `${data.totalEntries} heisters`;
        countEl.textContent = ended ? `${heisters} entered.`
            : data.totalEntries === 0 ? 'Nobody has entered yet. Be the first!'
            : `${heisters} ${data.totalEntries === 1 ? 'has' : 'have'} entered so far.`;
        countEl.style.display = ended && data.totalEntries === 0 ? 'none' : 'block';
    }
}

// --- SUBMIT GIVEAWAY ENTRY ---
async function handleGiveawaySubmit(event) {
    event.preventDefault();

    const user = getSavedUser();
    if (!user) {
        showToast('Please sign in with Steam first to enter.');
        return;
    }

    const tradeLinkInput = document.getElementById('tradelink');
    const submitBtn = event.target.querySelector('button[type="submit"]');
    if (submitBtn.disabled) return;
    // The reason stays below the box, because the message at the bottom goes away again
    const sayProblem = text => {
        showToast(text);
        tradeLinkInput.nextElementSibling.textContent = text;
    };
    const problem = tradeLinkProblem(tradeLinkInput.value.trim(), user.steamId);
    if (problem) {
        sayProblem(problem);
        tradeLinkInput.focus();
        return;
    }
    const originalLabel = submitBtn.textContent;
    const giveBack = holdFocus(event.target);
    submitBtn.disabled = true;
    submitBtn.textContent = 'Entering…';
    let entered = false;

    try {
        const data = await apiRequest('/api/giveaway/enter', {
            method: 'POST',
            body: JSON.stringify({ tradeLink: tradeLinkInput.value.trim() })
        });
        entered = true;
        tradeLinkInput.nextElementSibling.textContent = ''; // a problem from an earlier try
        showToast(data.message || 'Entry received! Good luck.');
        markGiveawayEntered();
        loadGiveawayInfo(); // refresh the "N heisters have entered" line
    } catch (err) {
        sayProblem(err.message);
    } finally {
        if (!entered) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalLabel;
        }
        giveBack(entered ? document.getElementById('prizeName') : submitBtn);
    }
}

// --- VISITOR COUNT ---
// Adds one to today's totals: which page was opened and, for someone arriving from outside,
// which website they came from and whether they use a phone or a computer. Nothing is kept
// in the browser. The server keeps totals, plus a scrambled code for about a day so it can count
// different visitors (see the rules page). A signed-in
// visitor's login is sent only so the server can leave out the admin's own visits.
//
// Links on our own profiles carry a mark, such as ?from=tiktok, because apps hide where a click
// came from. The mark is taken out of the address again, so a copied link doesn't pass it on.
const LINK_MARKS = {
    tiktok: 'tiktok.com', instagram: 'instagram.com', youtube: 'youtube.com', facebook: 'facebook.com',
    reddit: 'reddit.com', discord: 'discord.com', steam: 'steamcommunity.com', x: 'x.com'
};
function takeLinkMark() {
    const url = new URL(window.location.href);
    const mark = url.searchParams.get('from');
    if (mark === null) return '';
    url.searchParams.delete('from');
    window.history.replaceState(window.history.state, '', url);
    return Object.hasOwn(LINK_MARKS, mark.toLowerCase()) ? LINK_MARKS[mark.toLowerCase()] : '';
}

function countPageView() {
    const marked = takeLinkMark();
    const file = window.location.pathname.split('/').pop().replace('.html', '') || 'index';
    const page = /\/skins(\/|\.html$|$)/.test(window.location.pathname) ? 'skin' // all of them together
        : { index: 'home', market: 'market', giveaway: 'giveaway', trade: 'trade', rules: 'rules', 'sell-cheap-payday-2-skins': 'guide', invite: 'invite', wheel: 'wheel', worth: 'worth', offer: 'offer', wanted: 'wanted' }[file];
    const opened = performance.getEntriesByType('navigation')[0]?.type;
    if (!page || opened === 'reload' || navigator.webdriver) return;

    let from = '';
    try { from = new URL(document.referrer).hostname; } catch {} // no referrer: typed, bookmarked or from an app
    if (marked) from = marked;
    const query = new URLSearchParams({ page });
    if (from !== window.location.hostname && opened !== 'back_forward') {
        query.set('visit', '1');
        query.set('from', from);
        query.set('device', window.matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer');
    }
    const user = getSavedUser();
    fetch(`${BACKEND_URL}/api/traffic?${query}`, {
        method: 'POST',
        keepalive: true, // still counts when the visitor moves on while the server wakes up
        headers: user ? { Authorization: `Bearer ${user.token}` } : {}
    }).catch(() => {});
}

document.addEventListener('DOMContentLoaded', () => {
    processSteamLogin();
    initTheme();
    initNavToggle();
    initNavMenu('market', MARKET_MENU);
    initNavMenu('trade', TRADING_MENU);
    initNavMenu('giveaway', REWARDS_MENU);
    initSteamLoginLink();
    renderSteamUserBadge();
    const giveawayForm = document.getElementById('giveawayForm');
    if (giveawayForm) giveawayForm.addEventListener('submit', handleGiveawaySubmit);
    loadGiveawayInfo();
    initTradeLinkSaving();
    prefillTradeLink();
    renderAdminNavLink();
    showWheelNotice();
    renderGiveawayEntryState();

    // Wake the backend early: on the free plan it sleeps after ~15 minutes idle,
    // so this ping starts it while the visitor is still reading the page.
    fetch(`${BACKEND_URL}/`).catch(() => {});
    countPageView();
});
