// Loaded in <head>, before the page is drawn, so the right theme shows from the first frame.
// A choice made with the theme button wins; otherwise the visitor's system setting decides.
(() => {
    let theme = null;
    try { theme = localStorage.getItem('theme'); } catch {}
    if (theme !== 'light' && theme !== 'dark') {
        theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = theme;
})();
