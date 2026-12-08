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

    const state = {
        /* Persisted decks: { decks: [...], active: index of the current deck } */
        data: { decks: [createDeck("My deck")], active: 0 },
        /* Index of the selected card in the current deck */
        cur: 0,
        /* True while the edit form is open */
        editing: false,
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

    function persist() {
        state.graph.dirty = true;
        try {
            localStorage.setItem(STORAGE.decks, JSON.stringify(state.data));
        } catch (error) {
            if (!state.storageWarned) {
                state.storageWarned = true;
                alert("Browser storage is full or unavailable — your changes are NOT being saved. Use Export to back up your decks.");
            }
        }
    }

    function loadDecks() {
        try {
            const saved = localStorage.getItem(STORAGE.decks);
            const legacy = localStorage.getItem(STORAGE.legacyDecks);
            if (saved) {
                state.data = JSON.parse(saved);
            } else if (legacy) {
                const json = JSON.parse(legacy);
                state.data = { decks: [createDeck(json.metadata?.title || "Main deck", json)], active: 0 };
            }
        } catch (error) {
            /* Corrupted storage: start from an empty deck. */
        }
        if (!state.data.decks?.length) state.data = { decks: [createDeck("My deck")], active: 0 };
        state.data.active = Math.min(state.data.active || 0, state.data.decks.length - 1);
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
        loadDecks,
        loadUI,
        saveUI
    });
})();
