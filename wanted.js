// --- THE WANTED LIST (wanted.html) ---
// Players say which skin they look for and what they give for it; whoever has it sends a trade offer.
// Uses apiRequest, keepTrying, failText, getSavedUser, tradeLinkProblem, holdFocus, metalText,
// metalValueText, isSteamAvatar and showToast from main.js, and SKIN_PAGES from skins/list.js.

const WANTED_PAGE_SIZE = 100; // matches the server
const WANTED_SKIN_KEY = 'pd2_wanted_skin'; // the skin, while the visitor signs in on Steam
const want = id => document.getElementById(id);
let posts = [];
let wantedPage = 0;
let wantedRequest = 0; // only the newest answer counts
let wantedTimer = null;

function part(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(className, text, onClick) {
    const node = part('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
}

// Holding Enter down is one press, not many: otherwise the press that opens a form would also send it
const ignoreHeldEnter = event => { if (event.repeat && event.key === 'Enter') event.preventDefault(); };

const hasPage = name => typeof SKIN_PAGES === 'object' && Object.hasOwn(SKIN_PAGES, name);
const givesText = post => (post.priceScrap > 0
    ? `${metalText(post.priceScrap)}, ${metalValueText(post.priceCents)}`
    : `skins worth ${(post.priceCents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`);

function wantedRow(post, user) {
    const mine = user?.steamId === post.steamId;
    const row = part('li');
    const text = part('div');
    const title = part('h3');
    if (hasPage(post.skin)) {
        const link = part('a', null, post.skin);
        link.href = `skins/${SKIN_PAGES[post.skin]}.html`;
        title.append(link);
    } else title.textContent = post.skin;
    const gives = part('p', 'wanted-gives');
    gives.append('Gives ', part('strong', null, givesText(post)));
    text.append(title, part('p', null, post.condition || 'Any condition'), gives);
    if (post.note) text.append(part('p', 'listing-note', post.note));

    const from = part('p', 'wanted-from');
    const profile = part('a', null, mine ? 'Your post' : post.username);
    profile.href = `https://steamcommunity.com/profiles/${encodeURIComponent(post.steamId)}`;
    profile.target = '_blank';
    profile.rel = 'noopener noreferrer';
    from.append(profile, ` · ${new Date(post.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`);
    text.append(from);

    const actions = part('div', 'wanted-actions');
    if (mine) {
        let sure = false;
        actions.append(button('btn-remove', 'Remove', event => {
            const pressed = event.currentTarget;
            if (!sure) {
                sure = true;
                pressed.textContent = 'Click again';
                setTimeout(() => { sure = false; pressed.textContent = 'Remove'; }, 4000);
                return;
            }
            removePost(post, pressed);
        }));
        actions.firstChild.addEventListener('keydown', ignoreHeldEnter);
    } else {
        if (post.tradeLink?.startsWith('https://steamcommunity.com/tradeoffer/new/')) {
            const offer = part('a', 'btn', 'I have it');
            offer.href = post.tradeLink;
            offer.target = '_blank';
            offer.rel = 'noopener noreferrer';
            offer.title = 'Opens a Steam trade offer to this player';
            offer.append(part('span', 'sr-only', `, send ${post.username} a trade offer`));
            actions.append(offer);
        }
        actions.append(button('btn-report', 'Report', () => openReport(row, post)));
    }
    row.append(text, actions);
    return row;
}

function openReport(row, post) {
    const open = row.querySelector('.wanted-report');
    if (open) {
        open.remove();
        return;
    }
    const signedIn = !!getSavedUser();
    const form = part('form', 'wanted-report');
    const label = part('label', null, `What’s wrong with this post?${signedIn ? ' (optional)' : ''}`);
    const input = part('input');
    input.type = 'text';
    input.maxLength = 500;
    input.placeholder = 'e.g. asks for money';
    label.append(input);
    const send = part('button', 'btn-small-inline primary', 'Send report');
    const close = () => {
        form.remove();
        row.querySelector('.btn-report').focus({ preventScroll: true });
    };
    form.append(label, send, button('btn-small-inline', 'Cancel', close));
    form.addEventListener('keydown', ignoreHeldEnter);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!signedIn && input.value.trim().length < 3) {
            showToast('Please say what is wrong with this post.');
            input.focus();
            return;
        }
        send.disabled = true;
        try {
            showToast((await apiRequest(`/api/wanted/${post.id}/report`, { method: 'POST', body: JSON.stringify({ reason: input.value.trim() }) })).message);
            close();
        } catch (err) {
            showToast(err.message);
            send.disabled = false;
        }
    });
    row.append(form);
    input.focus();
}

async function removePost(post, pressed) {
    pressed.disabled = true;
    try {
        showToast((await apiRequest(`/api/wanted/${post.id}`, { method: 'DELETE' })).message);
    } catch (err) {
        showToast(err.message);
        if (err.status !== 404) {
            pressed.disabled = false;
            pressed.focus({ preventScroll: true });
            return;
        }
    }
    const place = posts.findIndex(p => p.id === post.id);
    posts = posts.filter(p => p.id !== post.id);
    showPosts();
    focusOn(want('wantedList').children[Math.min(place, posts.length - 1)]?.querySelector('a, button') || want('wantedHeading'));
}

function showPosts(more = !want('wantedMore').hidden) {
    const user = getSavedUser();
    const term = want('wantedSearch').value.trim();
    want('wantedList').replaceChildren(...posts.map(post => wantedRow(post, user)));
    want('wantedList').hidden = posts.length === 0;
    want('wantedMore').hidden = !more;
    want('wantedStatus').textContent = posts.length > 0 ? `${posts.length}${more ? '+' : ''} ${posts.length === 1 ? 'post' : 'posts'}`
        : term ? 'Nobody is looking for that right now.' : 'Nobody is looking for anything right now. Yours would be the first post.';
}

async function loadPosts(append = false) {
    const request = ++wantedRequest;
    const status = want('wantedStatus');
    const page = append ? wantedPage + 1 : 0;
    const slow = setTimeout(() => { if (request === wantedRequest) status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    const load = async () => (request !== wantedRequest ? null
        : apiRequest(`/api/wanted?${new URLSearchParams({ search: want('wantedSearch').value.trim(), page })}`).finally(() => clearTimeout(slow)));
    const found = await keepTrying(load, (err, again) => { if (request === wantedRequest) status.textContent = failText(err, again); });
    if (!found || request !== wantedRequest) return;
    wantedPage = page;
    const known = new Set(append ? posts.map(p => p.id) : []);
    posts = append ? [...posts, ...found.filter(p => !known.has(p.id))] : found;
    showPosts(found.length === WANTED_PAGE_SIZE);
}

// --- THE FORM ---
const metalFields = ['wantedRefined', 'wantedReclaimed', 'wantedScrap'];
const paysMetal = () => want('wantedPayMetal').checked;
const wholeMetal = () => metalFields.reduce((total, id, i) => total + (Number(want(id).value) || 0) * [9, 3, 1][i], 0);

function updateGives() {
    want('wantedSkinsBox').hidden = paysMetal();
    want('wantedMetalBox').hidden = !paysMetal();
}

function sayProblem(text, input) {
    want('wantedProblem').textContent = text;
    input?.focus();
}

async function submitPost(event) {
    event.preventDefault();
    const user = getSavedUser();
    const skin = want('wantedSkin').value.trim();
    const link = want('wantedTradeLink').value.trim();
    const price = Number(want('wantedPrice').value);
    if (skin.length < 3) return sayProblem('Which skin do you look for?', want('wantedSkin'));
    if (!paysMetal() && !(price >= 0.01 && price <= 5000)) return sayProblem('What are the skins worth that you give? Between $0.01 and $5,000.', want('wantedPrice'));
    if (paysMetal() && !(Number.isInteger(wholeMetal()) && wholeMetal() >= 1 && wholeMetal() <= 9000)) return sayProblem('Enter at least 1 scrap and at most 1,000 refined, in whole numbers.', want('wantedRefined'));
    const problem = tradeLinkProblem(link, user?.steamId ?? 0);
    if (problem) return sayProblem(problem, want('wantedTradeLink'));
    sayProblem('');

    const submit = want('wantedSubmit');
    const giveBack = holdFocus(want('wantedForm'));
    submit.disabled = true;
    submit.textContent = 'Posting…';
    try {
        const data = await apiRequest('/api/wanted', { method: 'POST', body: JSON.stringify({
            skin, condition: want('wantedCondition').value, note: want('wantedNote').value.trim(), tradeLink: link,
            ...(paysMetal() ? { priceScrap: wholeMetal() } : { price })
        }) });
        showToast(data.message);
        for (const id of ['wantedSkin', 'wantedNote', 'wantedPrice', 'wantedCondition', ...metalFields]) want(id).value = '';
        want('wantedSearch').value = '';
        want('wantedBox').open = false;
        posts = [data.post, ...posts.filter(p => p.id !== data.post.id)];
        showPosts();
        loadPosts();
    } catch (err) {
        sayProblem(err.message);
    } finally {
        submit.disabled = false;
        submit.textContent = 'Post it';
        giveBack(want('wantedBox').open ? submit : want('wantedBox').querySelector('summary'));
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const user = getSavedUser();
    want('wantedLogin').hidden = !!user;
    want('wantedBox').hidden = !user;
    // From a skin's page or a search without results: the name is filled in
    let wished = (new URLSearchParams(window.location.search).get('skin') || '').slice(0, 60);
    try {
        if (!user && wished) sessionStorage.setItem(WANTED_SKIN_KEY, wished);
        if (user) {
            wished ||= sessionStorage.getItem(WANTED_SKIN_KEY) || '';
            sessionStorage.removeItem(WANTED_SKIN_KEY);
        }
    } catch {}
    if (user && wished) {
        want('wantedSkin').value = wished;
        want('wantedBox').open = true;
    }
    if (typeof SKIN_PAGES === 'object') {
        want('wantedNames').append(...Object.keys(SKIN_PAGES).map(name => {
            const option = part('option');
            option.value = name;
            return option;
        }));
    }
    for (const id of ['wantedPaySkins', 'wantedPayMetal']) want(id).addEventListener('change', updateGives);
    updateGives();
    want('wantedForm').addEventListener('submit', submitPost);
    want('wantedForm').addEventListener('keydown', ignoreHeldEnter);
    want('wantedMore').addEventListener('click', () => loadPosts(true));
    want('wantedSearch').addEventListener('input', () => {
        clearTimeout(wantedTimer);
        wantedTimer = setTimeout(() => loadPosts(), 300);
    });
    loadPosts();
});
