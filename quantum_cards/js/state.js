/*
 * state.js — the single mutable application state (QE.state)
 * and the store helpers that read / persist it (QE.store).
 */
(() => {
    const QE = window.QuantumEditor;
    const { uid } = QE.utils;
    const { STORAGE, BROWSE_PAGE_SIZE } = QE.config;

    const createDeck = (name, options = {}) => ({
        id: uid(),
        name,
        metadata: options.metadata || {},
        categories: options.categories || {},
        algorithms: options.algorithms || []
    });

    /* Decks: { decks: [...], active: index of the current deck } */
    const official = { decks: [createDeck("Verified collection")], active: 0 };
    const sandbox = { decks: [createDeck("My deck")], active: 0 };

    const state = {
        /* Data mode (js/mode.js): "verified" (read-only) or "sandbox" (editable) */
        mode: "verified",
        /* Verified collection, loaded from the repository; never stored */
        official,
        /* "loading" | "ready" | "error" */
        officialStatus: "loading",
        /* Sandbox decks, saved in this browser */
        sandbox,
        /* True once the sandbox exists in storage (otherwise it is seeded from the official data) */
        sandboxSaved: false,
        /* The decks shown and edited: `official` or `sandbox` */
        data: official,
        /* Index of the selected card in the current deck */
        cur: 0,
        /* True while the edit form is open */
        editing: false,
        /* Open page tab ("community", "help", "references" — js/pages.js), or null */
        page: null,
        storageWarned: false,

        /* Persisted layout preferences: inspector width, inspector hidden, open sections */
        ui: { iw: 420, off: false },

        /* Responsive layout (not persisted): filters panel / drawer, bottom sheet */
        filtersOpen: false,
        sheetOpen: false,

        /* Text typed in "Find a tag" (narrows the chips, is not itself a filter) */
        tagQuery: "",

        /* Browse tab */
        browse: { view: "grid", sort: "name", dir: 1, limit: BROWSE_PAGE_SIZE },

        /* Filters shared by the browse list and the graph */
        filters: {
            tags: new Set(),
            mode: "any",
            open: { category: true, hardware_regime: true },
            ymin: "",
            ymax: "",
            conf: new Set(),
            proven: "",
            rel: "",
            refs: "",
            status: ""
        },

        /* Graph tab: options, simulation and rendered SVG elements */
        graph: {
            on: false,
            dirty: true,
            hide: false,
            src: "rel",
            min: 2,
            color: "hardware_regime",
            group: "category",
            ring: "hardware.evidence_max",
            labels: "auto",
            scope: "deck",
            focus: null,
            from: null,
            to: null,
            path: null,
            pathNodes: new Set(),
            pathEdges: new Set(),
            positions: {},
            alpha: 0,
            raf: 0,
            all: [],
            nodes: [],
            edges: [],
            adj: new Map(),
            nodeMap: new Map(),
            clusters: new Map(),
            nodeEls: [],
            edgeEls: [],
            clusterEls: [],
            view: { x: 0, y: 0, w: 1000, h: 640 },
            /* Size multiplier of nodes / labels so they stay readable when zoomed out */
            nodeScale: 1,
            labelScale: 1,
            /* True once the user zoomed or panned: resizes then keep their view */
            userZoomed: false,
            /* "Graph options" disclosure; null = default for the screen size */
            optionsOpen: null
        }
    };

    /* ---------- Accessors ---------- */

    const deck = () => state.data.decks[state.data.active];
    const cards = () => deck().algorithms;
    const card = () => cards()[state.cur];

    /* Returns true when it is fine to leave the edit form. */
    const confirmDiscard = () => !state.editing || confirm("Discard unsaved edits?");

    /* ---------- Persistence (localStorage) ---------- */

    /* Changes are only saved in Sandbox mode: the verified collection is read-only */
    function persist() {
        state.graph.dirty = true;
        if (state.mode === "sandbox") saveSandbox();
    }

    function saveSandbox() {
        try {
            localStorage.setItem(STORAGE.decks, JSON.stringify(state.sandbox));
        } catch (error) {
            if (!state.storageWarned) {
                state.storageWarned = true;
                alert("Browser storage is full or unavailable — your changes are NOT being saved. Use Export to back up your decks.");
            }
        }
    }

    /* Sandbox decks from storage (filled in place: state.data may point to them) */
    function loadDecks() {
        const target = state.sandbox;
        try {
            const saved = localStorage.getItem(STORAGE.decks);
            const legacy = localStorage.getItem(STORAGE.legacyDecks);
            if (saved) {
                Object.assign(target, JSON.parse(saved));
                state.sandboxSaved = true;
            } else if (legacy) {
                const json = JSON.parse(legacy);
                Object.assign(target, { decks: [createDeck(json.metadata?.title || "Main deck", json)], active: 0 });
                state.sandboxSaved = true;
            }
        } catch (error) {
            /* Corrupted storage: start from an empty deck. */
        }
        if (!target.decks?.length) Object.assign(target, { decks: [createDeck("My deck")], active: 0 });
        target.active = Math.min(target.active || 0, target.decks.length - 1);
    }

    function loadUI() {
        try {
            Object.assign(state.ui, JSON.parse(localStorage.getItem(STORAGE.ui) || "{}"));
        } catch (error) {
            /* Keep defaults. */
        }
    }

    function saveUI() {
        try {
            localStorage.setItem(STORAGE.ui, JSON.stringify(state.ui));
        } catch (error) {
            /* Layout preferences are optional. */
        }
    }

    QE.state = state;
    QE.store = Object.freeze({
        createDeck,
        deck,
        cards,
        card,
        confirmDiscard,
        persist,
        saveSandbox,
        loadDecks,
        loadUI,
        saveUI
    });
})();
