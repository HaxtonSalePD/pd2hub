// --- PAGE ONLY ADMINS CAN USE ---
// This file and private.html are public, so they are empty on purpose. The server sends the content,
// and only to an admin (PRIVATE PAGE in server.js): the page itself, its styles, its script and its pictures.
// Each part gets a temporary address (blob:) that works in this tab only, which is why the Content
// Security Policy of private.html allows blob: and no other page does.
// Uses getSavedUser and apiRequest from main.js.

const temporaryAddress = (content, type) => URL.createObjectURL(new Blob([content], { type }));

function addPrivatePart(tag, attributes) {
    return new Promise((resolve, reject) => {
        const node = Object.assign(document.createElement(tag), attributes);
        node.onload = resolve;
        node.onerror = () => reject(new Error('This page could not be opened. Please reload it.'));
        document.head.append(node);
    });
}

async function loadPrivatePage() {
    const status = document.getElementById('privateStatus');
    if (!getSavedUser()) {
        status.textContent = 'Sign in with Steam above to use this page.';
        return;
    }
    status.textContent = 'Opening the safehouse… (the server may need a minute to wake up)';
    try {
        const page = await apiRequest('/api/admin/private-page');
        const pictures = {};
        for (const [name, { type, data }] of Object.entries(page.pictures)) {
            pictures[name] = temporaryAddress(Uint8Array.from(atob(data), letter => letter.charCodeAt(0)), type);
        }
        const withPictures = text => Object.entries(pictures).reduce((result, [name, address]) => result.replaceAll(name, address), text);

        await addPrivatePart('link', { rel: 'stylesheet', href: temporaryAddress(withPictures(page.css), 'text/css') });
        document.getElementById('privateContent').innerHTML = withPictures(page.html);
        window.PD2 = { file: name => pictures[name] };
        status.textContent = '';
        await addPrivatePart('script', { src: temporaryAddress(page.script, 'text/javascript') });
    } catch (err) {
        document.getElementById('privateContent').replaceChildren();
        status.textContent = err.message;
    }
}

document.addEventListener('DOMContentLoaded', loadPrivatePage);
