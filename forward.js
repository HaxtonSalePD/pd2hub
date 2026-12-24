// PD2Hub has moved to https://pd2hub.github.io. Every page here sends its visitors to the same page there.
(() => {
    // Other projects share this address and could read what is saved here, so the old login is removed.
    // Only PD2Hub's own entries: the other projects may have saved things too.
    try {
        localStorage.removeItem('steam_user');
        localStorage.removeItem('pd2_show_skins');
        sessionStorage.removeItem('pd2_login_state');
    } catch {}

    const page = window.location.pathname.replace(/^\/pd2hub\/?/i, '');
    // Keep ?search and #section, but never pass on Steam's answer or a login
    const signingIn = /^login(\.html)?$/i.test(page) || /[?&#](openid\.|token=)/.test(window.location.search + window.location.hash);
    window.location.replace('https://pd2hub.github.io/'
        + (signingIn ? '' : page + window.location.search + window.location.hash));
})();
