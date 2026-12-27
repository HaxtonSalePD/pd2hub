// --- INVITE PAGE ---
// Two views on one page. Someone who opens a friend's link (invite.html?by=<code>) while signed
// out sees the invitation. Everyone else sees their own invite link and the partner section.
// Uses apiRequest, keepTrying, getSavedUser, invitedBy and showToast from main.js.

// Invite links start with this address
const SITE_ADDRESS = 'https://pd2hub.github.io';

async function copyText(text, message) {
    try {
        await navigator.clipboard.writeText(text);
        showToast(message);
    } catch {
        showToast('Your browser did not allow copying. Please select the text and copy it yourself.');
    }
}

function showInvite({ code, friends }) {
    document.getElementById('createInviteBtn').hidden = !!code;
    document.getElementById('inviteLinkArea').hidden = !code;
    if (code) document.getElementById('inviteLink').value = `${SITE_ADDRESS}/invite.html?by=${code}`;
    document.getElementById('inviteStatus').textContent = code
        ? 'The link stays the same, so you can send it as often as you like.'
        : 'We save the link with your Steam account.';

    const count = document.getElementById('inviteCount');
    const number = document.createElement('b');
    number.textContent = friends.toLocaleString('en-US');
    count.replaceChildren(number, friends === 1 ? ' friend joined' : ' friends joined');
    count.hidden = !code;
}

async function loadInvite() {
    document.getElementById('inviteSignedOut').hidden = true;
    document.getElementById('inviteSignedIn').hidden = false;
    const status = document.getElementById('inviteStatus');
    const slow = setTimeout(() => { status.textContent = SERVER_WAKING; }, SERVER_SLOW_MS);
    const invite = await keepTrying(() => apiRequest('/api/me/invite').finally(() => clearTimeout(slow)), (err, again) => {
        status.textContent = failText(err, again);
    });
    if (invite) showInvite(invite);
}

async function createInvite(event) {
    const button = event.currentTarget;
    const giveBack = holdFocus(button);
    button.disabled = true;
    try {
        showInvite(await apiRequest('/api/me/invite', { method: 'POST' }));
        document.getElementById('inviteLink').focus();
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
        if (!button.hidden) giveBack(button);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const user = getSavedUser();
    if (invitedBy() && !user) {
        document.getElementById('invited').hidden = false;
        document.getElementById('crewPage').hidden = true;
        document.getElementById('inviteTitle').textContent = 'A friend invited you';
        document.getElementById('inviteIntro').textContent = 'PD2Hub is a free place to swap PAYDAY 2 skins and win some too.';
        return;
    }
    const link = document.getElementById('inviteLink');
    link.addEventListener('focus', () => link.select());
    document.getElementById('createInviteBtn').addEventListener('click', createInvite);
    document.getElementById('copyInviteBtn').addEventListener('click', () => copyText(link.value, 'Invite link copied.'));
    document.getElementById('copySiteBtn').addEventListener('click', () => copyText(SITE_ADDRESS, 'Address copied.'));
    if (user) loadInvite();
});
