/*
 * theme.js — click on the title to cycle the theme: light → dark → auto.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;
    const { THEME_MODES } = QE.config;

    const root = document.documentElement;
    let theme = "auto";

    function applyTheme() {
        if (theme === "auto") root.removeAttribute("data-theme");
        else root.setAttribute("data-theme", theme);
    }

    function toggleTheme() {
        /* Read the DOM attribute so rapid clicks never get out of sync. */
        const current = root.getAttribute("data-theme") || "auto";
        theme = THEME_MODES[(THEME_MODES.indexOf(current) + 1) % THEME_MODES.length];
        applyTheme();
    }

    function bind() {
        $("#theme").addEventListener("click", toggleTheme);
        applyTheme();
    }

    QE.theme = Object.freeze({ bind });
})();
