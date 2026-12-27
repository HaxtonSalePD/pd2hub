// --- STEAM SIGN-IN LANDING PAGE ---
// Steam sends visitors back here after they sign in. This page hands Steam's answer
// to the backend, which checks it with Steam and returns a login token. The visitor
// then goes back to the page they started on, where main.js checks the per-tab
// state value and stores the token (the same path as before).
// Uses BACKEND_URL, SERVER_WAKING and SERVER_SLOW_MS from main.js.

const LOGIN_RETURN_PAGES = ['index', 'skins', 'worth', 'offer', 'wanted', 'trade', 'giveaway', 'market', 'admin', 'rules', 'sell-cheap-payday-2-skins', 'invite', 'wheel', 'private'];

document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get('page') || '';
    const page = LOGIN_RETURN_PAGES.includes(wanted) || /^skins\/[a-z0-9-]{1,80}$/.test(wanted) ? wanted : 'index';
    const state = params.get('state') || '';
    const invite = /^[a-z0-9]{8}$/.test(params.get('invite') || '') ? params.get('invite') : '';
    const openid = {};
    for (const [key, value] of params) {
        if (key.startsWith('openid.')) openid[key] = value;
    }
    // Keep Steam's answer out of the browser history
    window.history.replaceState(null, '', window.location.pathname);

    const status = document.getElementById('loginStatus');
    const back = document.getElementById('loginBack');
    // Trying again from the invite page keeps the friend's code
    back.href = invite ? `invite.html?by=${invite}` : `${page}.html`;
    const showProblem = message => {
        status.textContent = message;
        back.hidden = false;
    };

    if (openid['openid.mode'] !== 'id_res') {
        showProblem('Sign-in was cancelled. No worries — you can try again any time.');
        return;
    }

    const slow = setTimeout(() => { status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    try {
        const response = await fetch(`${BACKEND_URL}/auth/steam/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ openid })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.token) {
            throw new Error(data.error || 'That Steam sign-in could not be verified. Please try signing in again.');
        }
        window.location.replace(`${page}.html#token=${encodeURIComponent(data.token)}&state=${encodeURIComponent(state)}`);
    } catch (err) {
        // A TypeError means there was no answer; every browser words it differently
        showProblem(err instanceof TypeError
            ? 'Could not reach the server. It may still be waking up — please try signing in again in a minute.'
            : err.message);
    } finally {
        clearTimeout(slow);
    }
});
