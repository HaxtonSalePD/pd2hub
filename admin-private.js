// --- PRIVATE PAGE (admin page) ---
// The way to the page on the server that only admins can open. The server decides who gets in, and
// it also gives the page's name, so this public file doesn't say what it is.
// Uses BACKEND_URL, getSavedUser, apiRequest and showToast from main.js.

async function loadPrivatePage() {
    if (!getSavedUser()) return;
    try {
        document.getElementById('privateTitle').textContent = (await apiRequest('/api/admin/private-page')).name;
        document.getElementById('privatePanel').hidden = false;
    } catch {
        // Not an admin: the panel stays hidden, and admin.js already says why
    }
}

async function openPrivatePage() {
    const button = document.getElementById('privateBtn');
    button.disabled = true;
    try {
        const { path } = await apiRequest('/api/admin/private-page', { method: 'POST' });
        window.location.href = BACKEND_URL + path;
    } catch (err) {
        showToast(err.message);
    } finally {
        button.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('privateBtn').addEventListener('click', openPrivatePage);
    loadPrivatePage();
});
