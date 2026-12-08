/*
 * app.js — main render loop, tabs, layout (inspector, splitter, keyboard)
 * and application start-up. Loaded last.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc } = QE.utils;
    const { AXES, DEFAULT_DATA_FILE, DEFAULT_DATA_URL } = QE.config;
    const state = QE.state;
    const { createDeck, deck, cards, persist, loadDecks, loadUI, saveUI, confirmDiscard } = QE.store;
    const { axisValue, sortValues, categories, graphKey } = QE.model;
    const { fitView } = QE.graphLayout;

    const graph = state.graph;

    /* ---------- Header selects (axis, value, deck, category datalist) ---------- */

    function renderHeader() {
        const axisSelect = $("#ax");
        const axis = axisSelect.value || "category";
        axisSelect.innerHTML = AXES.map(([k, l]) => `<option value="${k}" ${k === axis ? "selected" : ""}>${l}</option>`).join("");

        const valueSelect = $("#cat");
        const previous = valueSelect.value;
        const values = sortValues(axis, new Set(cards().map((a) => axisValue(a, axis)).filter(Boolean)));
        valueSelect.innerHTML = '<option value="">All values</option>' +
            values.map((v) => `<option ${v === previous ? "selected" : ""}>${esc(v)}</option>`).join("");

        $("#deck").innerHTML = state.data.decks
            .map((d, i) => `<option value="${i}" ${i === state.data.active ? "selected" : ""}>${esc(d.name)} (${d.algorithms.length})</option>`)
            .join("");

        $("#cats").innerHTML = categories().map((c) => `<option value="${esc(c)}">`).join("");
    }

    function emptyDeckHtml() {
        return `<div class="empty"><h2>“${esc(deck().name)}” is empty</h2>` +
            `<p>Import one or more JSON files (button above, or drop files anywhere on this page), or add a card. ` +
            `Edits autosave in this browser; use Export to save files.</p></div>`;
    }

    /* ---------- Main render ---------- */

    const currentTab = () => (state.editing ? "edit" : graph.on ? "graph" : "browse");

    /* Inspector: side column (desktop, toggled by ui.off) or bottom sheet (compact, sheetOpen) */
    function updateInspector(tab = currentTab()) {
        const hasContent = tab !== "edit" && !(tab === "browse" && !cards().length);
        const show = hasContent && (QE.responsive.isCompact() ? state.sheetOpen : !state.ui.off);
        const button = $("#ibtn");
        $("#insp").hidden = !show;
        $("#split").hidden = !show;
        button.hidden = tab === "edit";
        button.className = show ? "tb pri" : "tb";
        button.setAttribute("aria-pressed", String(show));
    }

    function render() {
        if (state.editing && !cards().length) state.editing = false;
        if (state.editing) graph.on = false;
        const tab = currentTab();

        renderHeader();
        $$("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
        QE.filters.refresh();
        updateInspector(tab);

        const inspector = $("#insp-body");
        const pane = $("#pane");

        if (tab === "graph") {
            if (!$("#gside")) inspector.innerHTML = '<div id="gside"></div>';
            QE.graphView.show();
            return;
        }
        if (!cards().length) {
            pane.innerHTML = emptyDeckHtml();
            inspector.innerHTML = "";
            return;
        }
        if (tab === "edit") {
            pane.innerHTML = QE.editor.render();
            return;
        }
        pane.innerHTML = QE.browse.render(QE.filters.visibleIndices());
        QE.browse.renderInspector();
        pane.querySelector(".on")?.scrollIntoView?.({ block: "nearest" });
    }

    function setTab(tab) {
        if (tab !== "edit" && !confirmDiscard()) return;
        if (tab === "edit" && !cards().length) return;
        state.editing = tab === "edit";
        graph.on = tab === "graph";
        if (graph.on && cards()[state.cur]) graph.focus = graphKey(state.data.active, cards()[state.cur].id);
        graph.dirty = true;
        render();
    }

    /* ---------- Layout wiring ---------- */

    function setInspectorWidth(width) {
        document.documentElement.style.setProperty("--iw", width + "px");
    }

    function bindSplitter() {
        const splitter = $("#split");
        let dragging = false;
        splitter.addEventListener("pointerdown", (e) => {
            dragging = true;
            splitter.setPointerCapture?.(e.pointerId);
            splitter.classList.add("drag");
        });
        splitter.addEventListener("pointermove", (e) => {
            if (!dragging) return;
            state.ui.iw = Math.round(Math.max(240, Math.min(innerWidth * 0.7, innerWidth - e.clientX)));
            setInspectorWidth(state.ui.iw);
        });
        splitter.addEventListener("pointerup", () => {
            dragging = false;
            splitter.classList.remove("drag");
            saveUI();
        });
    }

    function bindLayout() {
        $$("#tabs [data-tab]").forEach((button) => {
            button.addEventListener("click", () => setTab(button.dataset.tab));
        });

        $("#ibtn").addEventListener("click", () => {
            if (QE.responsive.isCompact()) {
                QE.responsive.setSheetOpen(!state.sheetOpen);
                return;
            }
            state.ui.off = !state.ui.off;
            saveUI();
            render();
        });

        bindSplitter();

        /* ← / → browse the cards (not while typing, editing or in a dialog) */
        window.addEventListener("keydown", (e) => {
            if (QE.dialog.isOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || state.editing) return;
            if (e.key === "ArrowRight") QE.browse.step(1);
            if (e.key === "ArrowLeft") QE.browse.step(-1);
        });

        /* Every <… data-action="…"> button / link */
        document.addEventListener("click", QE.actions.dispatch);
    }

    /* Empty storage + page served over http(s): load the merged JSON of the repository */
    function loadDefaultData() {
        if (state.data.decks.some((d) => d.algorithms.length) || !location.protocol.startsWith("http")) return;
        fetch(DEFAULT_DATA_URL)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error(response.statusText))))
            .then((json) => {
                const loaded = QE.importer.normalize(json, DEFAULT_DATA_FILE)[0];
                state.data.decks[state.data.active] = createDeck(loaded.name, {
                    metadata: loaded.metadata,
                    categories: loaded.categories,
                    algorithms: loaded.algorithms
                });
                state.cur = 0;
                graph.on = true;
                graph.dirty = true;
                persist();
                render();
                setTimeout(fitView, 1200);
            })
            .catch(() => {
                /* No default data: the user can still import files. */
            });
    }

    /* ---------- Start-up ---------- */

    function init() {
        loadUI();
        QE.theme.bind();
        QE.responsive.bind();
        QE.cardView.bind();
        QE.filters.bind();
        QE.browse.bind();
        QE.editor.bind();
        QE.decks.bind();
        QE.importer.bind();
        QE.exporter.bind();
        QE.graphView.bind();
        QE.graphPanel.bind();
        bindLayout();

        setInspectorWidth(state.ui.iw);

        loadDecks();
        /* The graph is the main view: open on it when there are cards */
        graph.on = cards().length > 0;
        render();
        if (graph.on) setTimeout(fitView, 1200);

        loadDefaultData();
    }

    QE.app = Object.freeze({ render, updateInspector, setTab, init });

    init();
})();
