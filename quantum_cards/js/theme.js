/*
 * theme.js — light / dark theme button in the header.
 *
 * With no saved choice the page follows the system setting (css/theme.css).
 * Clicking the button switches to the other theme and remembers it in this
 * browser; js/theme-init.js applies the saved choice before the first paint.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;
    const { STORAGE } = QE.config;

    const root = document.documentElement;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

    /* Theme on screen: the saved choice, else the system setting */
    const current = () => root.getAttribute("data-theme") || (systemDark.matches ? "dark" : "light");

    function updateButton() {
        const dark = current() === "dark";
        const button = $("#theme-toggle");
        const label = dark ? "Switch to light mode" : "Switch to dark mode";
        button.textContent = dark ? "☀" : "☾"; /* ☀ in dark mode, ☾ in light mode */
        button.title = label;
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-pressed", String(dark));
    }

    function toggleTheme() {
        const theme = current() === "dark" ? "light" : "dark";
        root.setAttribute("data-theme", theme);
        try {
            localStorage.setItem(STORAGE.theme, theme);
        } catch (error) {
            /* The choice only lasts for this visit. */
        }
        updateButton();
    }

    function bind() {
        $("#theme-toggle").addEventListener("click", toggleTheme);
        /* No saved choice: the icon follows a change of the system setting */
        systemDark.addEventListener("change", updateButton);
        updateButton();
    }

    QE.theme = Object.freeze({ bind });
})();
