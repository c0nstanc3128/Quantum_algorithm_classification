/*
 * pages.js — full-width pages shown in the centre pane instead of a card view:
 * Submissions (js/community.js), Help and References.
 *
 * Each page is cloned once from <template id="tpl-<name>"> in index.html and
 * kept in memory: re-renders (search, filters…) and tab switches do not wipe
 * what the user typed in it.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;

    /* Tab names (data-tab in index.html) that open a page */
    const NAMES = Object.freeze(["community", "help", "references"]);

    const roots = new Map();
    const hooks = new Map();

    const isPage = (name) => NAMES.includes(name);

    /*
     * register("community", { setup(root), show(root) })
     * setup runs once when the page is first built, show on every display.
     */
    function register(name, handlers) {
        hooks.set(name, handlers);
    }

    function root(name) {
        if (!roots.has(name)) {
            const element = $(`#tpl-${name}`).content.firstElementChild.cloneNode(true);
            roots.set(name, element);
            hooks.get(name)?.setup?.(element);
        }
        return roots.get(name);
    }

    function show(name) {
        const pane = $("#pane");
        const element = root(name);
        if (pane.firstElementChild !== element || pane.childElementCount !== 1) {
            pane.replaceChildren(element);
            pane.scrollTop = 0;
        }
        hooks.get(name)?.show?.(element);
    }

    QE.pages = Object.freeze({ NAMES, isPage, register, show });
})();
