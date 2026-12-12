/*
 * mode.js — data mode: Verified or Sandbox.
 *
 *   Verified  the official collection (DEFAULT_DATA_URL), loaded at every
 *             visit, read-only and never stored: what everyone sees.
 *   Sandbox   an editable copy saved in this browser only (STORAGE.decks):
 *             import, add, edit, decks. Starts as a copy of the official data.
 *
 * state.data points to state.official or state.sandbox; every module keeps
 * reading state.data. Actions that change data call requireSandbox() first.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc, clone } = QE.utils;
    const { STORAGE, DEFAULT_DATA_FILE, DEFAULT_DATA_URL } = QE.config;
    const state = QE.state;
    const { createDeck, confirmDiscard, saveSandbox } = QE.store;

    const MODES = {
        verified: {
            label: "Verified",
            title: "Official collection, read-only. Click to change the data mode.",
            text: "The official collection of the repository, read-only. Always up to date; Export works."
        },
        sandbox: {
            label: "Sandbox",
            title: "Editable copy saved in this browser. Click to change the data mode.",
            text: "Your editable copy, saved in this browser only. Import, add, edit and manage decks here; " +
                "send your changes to the collection from the Submissions tab."
        }
    };

    const isSandbox = () => state.mode === "sandbox";

    /* ---------- Preference ---------- */

    function loadPreference() {
        try {
            return localStorage.getItem(STORAGE.mode) === "sandbox" ? "sandbox" : "verified";
        } catch (error) {
            return "verified";
        }
    }

    function savePreference() {
        try {
            localStorage.setItem(STORAGE.mode, state.mode);
        } catch (error) {
            /* The mode falls back to Verified on the next visit. */
        }
    }

    /* ---------- Switching ---------- */

    /* Positions, focus and path refer to the other data set: start the graph afresh */
    function resetGraph() {
        const graph = state.graph;
        Object.assign(graph, {
            dirty: true,
            positions: {},
            nodes: [],
            focus: null,
            from: null,
            to: null,
            path: null,
            pathNodes: new Set(),
            pathEdges: new Set(),
            userZoomed: false
        });
    }

    function updateUi() {
        const badge = $("#mode-badge");
        const mode = MODES[state.mode];
        badge.textContent = mode.label;
        badge.title = mode.title;
        badge.classList.toggle("sandbox", isSandbox());
        document.body.classList.toggle("mode-verified", !isSandbox());
        document.body.classList.toggle("mode-sandbox", isSandbox());
    }

    function setMode(mode) {
        if (mode === state.mode || !MODES[mode]) return;
        if (!confirmDiscard()) return;
        state.mode = mode;
        state.data = isSandbox() ? state.sandbox : state.official;
        state.editing = false;
        state.cur = 0;
        resetGraph();
        savePreference();
        updateUi();
        QE.app.render();
        if (state.graph.on) setTimeout(QE.graphLayout.fitView, 1200);
    }

    function chooseDialog() {
        const options = Object.entries(MODES).map(([key, mode]) =>
            `<label class="r"><input type="radio" name="dm" value="${key}" ${key === state.mode ? "checked" : ""}>` +
            `<span><b>${mode.label}</b><br><span class="hint">${esc(mode.text)}</span></span></label>`
        ).join("");
        QE.dialog.open("Data mode", options, "Use this mode", () => setMode($("[name=dm]:checked").value));
    }

    /*
     * Guard for actions that change data. In Verified mode, offers to switch
     * to Sandbox and then runs `then` (e.g. the import the user asked for).
     */
    function requireSandbox(action, then) {
        if (isSandbox()) return true;
        QE.dialog.open(
            "Sandbox only",
            `<p class="hint">The verified collection is read-only. Switch to the Sandbox — your editable copy, ` +
            `saved in this browser — to ${esc(action)}.</p>`,
            "Switch to Sandbox",
            () => {
                setMode("sandbox");
                if (isSandbox() && then) setTimeout(then);
            }
        );
        return false;
    }

    /* ---------- Official collection ---------- */

    function emptyHtml() {
        if (state.officialStatus === "loading") {
            return '<div class="empty"><h2>Loading the verified collection…</h2></div>';
        }
        return `<div class="empty"><h2>The verified collection could not be loaded</h2>` +
            `<p>${esc(DEFAULT_DATA_FILE)} is read from the site: open this page through a web server ` +
            `(not as a local file). You can still switch to the ` +
            `<button type="button" class="link-btn" data-action="mode-choose">Sandbox</button> and import your own files.</p></div>`;
    }

    function loadOfficial() {
        if (!location.protocol.startsWith("http")) {
            state.officialStatus = "error";
            QE.app.render();
            QE.router.dataReady();
            return;
        }
        fetch(DEFAULT_DATA_URL)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error(response.statusText))))
            .then((json) => {
                const wasEmpty = !state.data.decks.some((d) => d.algorithms.length);
                const loaded = QE.importer.normalize(json, DEFAULT_DATA_FILE)[0];
                const official = createDeck(loaded.name, {
                    metadata: loaded.metadata,
                    categories: loaded.categories,
                    algorithms: loaded.algorithms
                });
                state.official.decks = [official];
                state.official.active = 0;
                state.officialStatus = "ready";

                /* First visit (nothing saved): the sandbox starts as a copy of the official data */
                if (!state.sandboxSaved) {
                    state.sandbox.decks = [clone(official)];
                    state.sandbox.active = 0;
                    saveSandbox();
                }
                if (!isSandbox() || !state.sandboxSaved) {
                    state.cur = 0;
                    resetGraph();
                }
                state.sandboxSaved = true;
                /* The graph is the main view: open on it once the cards arrive */
                if (wasEmpty && state.data.decks.some((d) => d.algorithms.length) && !state.page) {
                    state.graph.on = true;
                }
                QE.app.render();
                /* A card or tab named in the address now wins over the default graph */
                QE.router.dataReady();
                if (state.graph.on) setTimeout(QE.graphLayout.fitView, 1200);
            })
            .catch(() => {
                state.officialStatus = "error";
                QE.app.render();
                QE.router.dataReady();
            });
    }

    /* ---------- Start-up ---------- */

    /* Called once the sandbox decks are loaded (QE.store.loadDecks) */
    function init() {
        state.mode = loadPreference();
        state.data = isSandbox() ? state.sandbox : state.official;
        updateUi();
    }

    function bind() {
        $("#mode-badge").addEventListener("click", chooseDialog);
        QE.actions.register({ "mode-choose": chooseDialog });
    }

    QE.mode = Object.freeze({ isSandbox, setMode, requireSandbox, emptyHtml, loadOfficial, init, bind });
})();
