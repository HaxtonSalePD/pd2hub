// --- INVITE PAGE ---
// Two views on one page. Someone who opens a friend's link (invite.html?by=<code>) while signed
// out sees the invitation. Everyone else sees their own invite link and the partner section.
// Uses apiRequest, getSavedUser, invitedBy and showToast from main.js.

// Links always name the short address, whichever of the two sites the player is on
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
    const slow = setTimeout(() => {
        status.textContent = 'Waking the server. This can take up to a minute.';
    }, 3500);
    try {
        showInvite(await apiRequest('/api/me/invite'));
    } catch {
        status.textContent = 'Could not load your link. Reload the page in a minute to try again.';
    } finally {
        clearTimeout(slow);
    }
}

async function createInvite(event) {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        showInvite(await apiRequest('/api/me/invite', { method: 'POST' }));
        document.getElementById('inviteLink').focus();
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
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
