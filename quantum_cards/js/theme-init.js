/*
 * theme-init.js — applies the saved theme before the page is painted, so a
 * dark choice does not flash white on load. Loaded without `defer` in <head>.
 * The key must match STORAGE.theme in js/config.js; the button is js/theme.js.
 */
(() => {
    try {
        const theme = localStorage.getItem("qc-theme");
        if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
    } catch (error) {
        /* No storage: follow the system setting. */
    }
})();
