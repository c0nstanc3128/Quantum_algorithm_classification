/*
 * router.js — the address bar follows the view, so views and cards can be
 * shared and the browser's Back / Forward buttons work:
 *
 *   #browse  #graph  #community  #help  #references   a tab
 *   #card/<id>                                         a card, open in Browse
 *
 * Changing tab adds a history entry; changing card inside the same tab only
 * replaces it (← / → through 100 cards would otherwise flood the history).
 * The edit form is not in the address: it shows as the card being edited.
 */
(() => {
    const QE = window.QuantumEditor;
    const state = QE.state;
    const { card } = QE.store;

    const TABS = ["browse", "graph", "community", "help", "references"];

    /* False until start(): the first render must not overwrite the address it reads */
    let started = false;
    /* Route waiting for the verified collection to load */
    let pending = null;
    /* True while a route is applied: render() must not rewrite the address meanwhile */
    let applying = false;

    const hasCards = () => state.data.decks.some((d) => d.algorithms.length);

    /* ---------- State → address ---------- */

    function currentHash() {
        if (state.page) return "#" + state.page;
        if (state.graph.on) return "#graph";
        const current = card();
        return current ? "#card/" + encodeURIComponent(current.id) : "#browse";
    }

    /* "#card/…" belongs to the Browse view */
    const viewOf = (hash) => {
        const name = hash.slice(1).split("/")[0];
        return name === "card" ? "browse" : name;
    };

    /* Called after every render and card selection */
    function sync() {
        if (!started || applying || pending) return;
        /* Nothing to point at while the verified collection is still loading */
        if (!hasCards() && state.officialStatus === "loading") return;
        const hash = currentHash();
        if (location.hash === hash) return;
        /* No hash yet, or same view: replace (Back would otherwise show the same view again) */
        const sameView = !location.hash || viewOf(location.hash) === viewOf(hash);
        history[sameView ? "replaceState" : "pushState"](null, "", hash);
    }

    /* ---------- Address → state ---------- */

    /* Index of a card id: current deck first, then the other decks */
    function findCard(id) {
        const decks = state.data.decks;
        const order = [state.data.active, ...decks.map((_, d) => d).filter((d) => d !== state.data.active)];
        for (const d of order) {
            const i = decks[d].algorithms.findIndex((c) => c.id === id);
            if (i >= 0) return { d, i };
        }
        return null;
    }

    function apply(hash) {
        const [name, ...rest] = hash.replace(/^#/, "").split("/");
        if (!name) return;
        applying = true;
        try {
            if (name === "card") {
                const found = findCard(decodeURIComponent(rest.join("/")));
                if (found && QE.store.confirmDiscard()) {
                    state.editing = false;
                    state.data.active = found.d;
                    state.cur = found.i;
                    QE.app.setTab("browse");
                    /* Small screens: the card opens in the bottom sheet */
                    if (QE.responsive.isCompact()) QE.responsive.setSheetOpen(true);
                } else if (!found) {
                    QE.app.setTab("browse");
                }
            } else if (TABS.includes(name)) {
                QE.app.setTab(name);
            }
        } finally {
            applying = false;
        }
        /* Unknown card or tab, cancelled change: show the real view in the address */
        sync();
    }

    /* ---------- Start-up ---------- */

    /* Called once the page is rendered; the verified data may still be loading */
    function start() {
        started = true;
        window.addEventListener("hashchange", () => apply(location.hash));
        if (!location.hash) {
            sync();
            return;
        }
        if (hasCards() || state.officialStatus !== "loading") apply(location.hash);
        else pending = location.hash;
    }

    /* Called by mode.js when the verified collection is loaded (or failed to) */
    function dataReady() {
        if (pending) {
            const hash = pending;
            pending = null;
            apply(hash);
        } else {
            sync();
        }
    }

    /* "Copy link" button of the inspector */
    function copyLink(button) {
        const current = card();
        if (!current) return;
        const url = location.href.replace(/#.*$/, "") + "#card/" + encodeURIComponent(current.id);
        const done = (text) => {
            button.textContent = text;
            setTimeout(() => { button.textContent = "Copy link"; }, 1500);
        };
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(url).then(() => done("Copied ✓"), () => prompt("Link to this card:", url));
        } else {
            prompt("Link to this card:", url);
        }
    }

    QE.actions.register({ "card-link": copyLink });
    QE.router = Object.freeze({ sync, start, dataReady, currentHash });
})();
