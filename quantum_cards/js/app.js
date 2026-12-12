/*
 * app.js — main render loop, tabs, layout (inspector, splitter, keyboard)
 * and application start-up. Loaded last.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc } = QE.utils;
    const { AXES } = QE.config;
    const state = QE.state;
    const { deck, cards, loadDecks, loadUI, saveUI, confirmDiscard } = QE.store;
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
        if (!QE.mode.isSandbox()) return QE.mode.emptyHtml();
        return `<div class="empty"><h2>“${esc(deck().name)}” is empty</h2>` +
            `<p>Import one or more JSON files (button above, or drop files anywhere on this page), or add a card. ` +
            `Edits autosave in this browser; use Export to save files.</p></div>`;
    }

    /* ---------- Main render ---------- */

    const currentTab = () => (state.editing ? "edit" : graph.on ? "graph" : state.page || "browse");

    /* Inspector: side column (desktop, toggled by ui.off) or bottom sheet (compact, sheetOpen) */
    function updateInspector(tab = currentTab()) {
        const noInspector = tab === "edit" || QE.pages.isPage(tab);
        const hasContent = !noInspector && !(tab === "browse" && !cards().length);
        const show = hasContent && (QE.responsive.isCompact() ? state.sheetOpen : !state.ui.off);
        const button = $("#ibtn");
        $("#insp").hidden = !show;
        $("#split").hidden = !show;
        button.hidden = noInspector;
        button.className = show ? "tb pri" : "tb";
        button.setAttribute("aria-pressed", String(show));
    }

    /* Draw the current view, then put it in the address bar (js/router.js) */
    function render() {
        draw();
        QE.router.sync();
    }

    function draw() {
        if (state.editing && !cards().length) state.editing = false;
        if (state.editing) graph.on = false;
        /* Opening a card or the graph from elsewhere (import, graph node…) leaves the page */
        if (state.editing || graph.on) state.page = null;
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
        if (QE.pages.isPage(tab)) {
            QE.pages.show(tab);
            QE.footer.attach(pane);
            return;
        }
        if (!cards().length) {
            pane.innerHTML = emptyDeckHtml();
            inspector.innerHTML = "";
            QE.footer.attach(pane);
            return;
        }
        if (tab === "edit") {
            pane.innerHTML = QE.editor.render();
            return;
        }
        pane.innerHTML = QE.browse.render(QE.filters.visibleIndices());
        QE.footer.attach(pane);
        QE.browse.renderInspector();
        pane.querySelector(".on")?.scrollIntoView?.({ block: "nearest" });
    }

    function setTab(tab) {
        if (tab !== "edit" && !confirmDiscard()) return;
        if (tab === "edit" && !cards().length) return;
        if (tab === "edit" && !QE.mode.requireSandbox("edit cards", () => setTab("edit"))) return;
        state.editing = tab === "edit";
        graph.on = tab === "graph";
        state.page = QE.pages.isPage(tab) ? tab : null;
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

        /* ← / → browse the cards (not while typing, editing, on a page or in a dialog) */
        window.addEventListener("keydown", (e) => {
            if (QE.dialog.isOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || state.editing || state.page) return;
            if (e.key === "ArrowRight") QE.browse.step(1);
            if (e.key === "ArrowLeft") QE.browse.step(-1);
        });

        /* Every <… data-action="…"> button / link */
        document.addEventListener("click", QE.actions.dispatch);
    }

    /* ---------- Start-up ---------- */

    function init() {
        loadUI();
        QE.theme.bind();
        QE.mode.bind();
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
        QE.mode.init();
        /* The graph is the main view: open on it when there are cards */
        graph.on = cards().length > 0;
        render();
        if (graph.on) setTimeout(fitView, 1200);

        /* Verified collection (and first sandbox copy) from the repository */
        /* Open the view or card named in the address (#graph, #card/<id>…) */
        QE.router.start();
        QE.mode.loadOfficial();
    }

    QE.app = Object.freeze({ render, updateInspector, setTab, init });

    init();
})();
