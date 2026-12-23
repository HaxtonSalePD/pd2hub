// Loaded in <head>, before the page is drawn, so the right theme shows from the first frame.
// Dark is the default; the theme button switches to light and the choice is remembered.
(() => {
    let theme = null;
    try { theme = localStorage.getItem('theme'); } catch {}
    document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
})();
