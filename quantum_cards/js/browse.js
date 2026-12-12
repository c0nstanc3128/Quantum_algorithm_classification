/*
 * browse.js — "Browse" tab: grid / table of cards, sorting, selection,
 * keyboard navigation and the inspector showing the selected card.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc } = QE.utils;
    const { SORTS, TABLE_COLUMNS } = QE.config;
    const state = QE.state;
    const { cards, card, confirmDiscard } = QE.store;
    const { colorFor, completeness, completenessColor, COMPLETENESS, sortValue, graphKey } = QE.model;
    const { tag } = QE.cardView;

    const browse = state.browse;

    /* ---------- Sorting ---------- */

    function sortedVisible(indices) {
        const key = browse.sort;
        const dir = browse.dir;
        return [...indices].sort((x, y) => {
            let a = sortValue(cards()[x], key);
            let b = sortValue(cards()[y], key);
            if (typeof a === "number" || typeof b === "number" || key === "year") {
                a = a ?? -1e9;
                b = b ?? -1e9;
                return (a - b) * dir;
            }
            return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true, sensitivity: "base" }) * dir;
        });
    }

    /* ---------- Rendering ---------- */

    const provenLabel = (p) => (p === true ? "proven" : p === false ? "unproven" : esc(p));

    function toolbarHtml(count) {
        const viewButton = (view, label) =>
            `<button data-action="browse-view" data-view="${view}" class="${browse.view === view ? "pri" : ""}">${label}</button>`;
        const sortOptions = SORTS.map(([k, l]) => `<option value="${k}" ${k === browse.sort ? "selected" : ""}>${l}</option>`).join("");
        return `<div class="bar">` +
            `<span class="seg">${viewButton("grid", "▦ Grid")}${viewButton("table", "☰ Table")}</span>` +
            `<label class="inl">Sort <select id="bsort">${sortOptions}</select></label>` +
            `<button data-action="browse-direction" title="Toggle direction">${browse.dir > 0 ? "↑ ascending" : "↓ descending"}</button>` +
            `<span class="sp"></span>` +
            `<span class="hint">${count} of ${cards().length} cards</span>` +
            `</div>`;
    }

    function tileHtml(i) {
        const a = cards()[i];
        const comp = completeness(a);
        const missing = comp.miss.length ? " — missing: " + esc(comp.miss.join(", ")) : "";
        return `<div class="tile ${i === state.cur ? "on" : ""}" data-i="${i}">` +
            `<h3>${esc(a.name || "(untitled)")}</h3>` +
            `<div class="cls">` +
                `<span class="pill">${esc(a.category)}</span>` +
                (a.year ? `<span class="pill">${esc(a.year)}</span>` : "") +
                (a.hardware_regime ? tag(a.hardware_regime, colorFor("hardware_regime", a.hardware_regime)) : "") +
                (a.hardware?.evidence_max ? tag(a.hardware.evidence_max, colorFor("hardware.evidence_max", a.hardware.evidence_max)) : "") +
            `</div>` +
            `<p>${esc(a.problem)}</p>` +
            `<span class="cpb" title="Completeness ${comp.n}/${comp.t}${missing}"><i style="width:${100 * comp.n / comp.t}%;background:${completenessColor(comp)}"></i></span>` +
            `<div class="meta">` +
                `<span>${esc(a.confidence)}</span>` +
                `<span>${provenLabel(a.speedup?.proven)}</span>` +
                `<span>${(a.related || []).length} links</span>` +
                `<span>${comp.n}/${COMPLETENESS.length}</span>` +
            `</div>` +
            `</div>`;
    }

    function tableHtml(indices) {
        const dotted = (key, value) => (value ? `<span class="dot" style="background:${colorFor(key, value)}"></span>${esc(value)}` : "");
        const head = TABLE_COLUMNS.map(([key, label]) =>
            `<th data-action="browse-sort" data-s="${key}">${label}${browse.sort === key ? (browse.dir > 0 ? " ▲" : " ▼") : ""}</th>`
        ).join("");
        const rows = indices.map((i) => {
            const a = cards()[i];
            return `<tr data-i="${i}" class="${i === state.cur ? "on" : ""}">` +
                `<td>${esc(a.name)}</td>` +
                `<td>${esc(a.category)}</td>` +
                `<td>${esc(a.technique)}</td>` +
                `<td>${esc(a.speedup_class)}</td>` +
                `<td>${dotted("hardware_regime", a.hardware_regime)}</td>` +
                `<td>${dotted("hardware.evidence_max", a.hardware?.evidence_max)}</td>` +
                `<td>${esc(a.year ?? "")}</td>` +
                `<td>${esc(a.confidence)}</td>` +
                `<td>${esc(a.speedup?.proven)}</td>` +
                `<td>${esc(a.status)}</td>` +
                `<td>${(a.related || []).length}</td>` +
                `<td>${completeness(a).n}/${COMPLETENESS.length}</td>` +
                `</tr>`;
        }).join("");
        return `<div class="tw"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    }

    function render(indices) {
        const sorted = sortedVisible(indices);
        const shown = sorted.slice(0, browse.limit);
        const toolbar = toolbarHtml(indices.length);
        if (!indices.length) return toolbar + '<p class="hint">No cards match the current filters.</p>';

        const body = browse.view === "grid"
            ? `<div class="tiles">${shown.map(tileHtml).join("")}</div>`
            : tableHtml(shown);
        const more = sorted.length > shown.length
            ? `<p><button data-action="browse-more">Show more (${shown.length} of ${sorted.length} shown)</button></p>`
            : "";
        return toolbar + body + more;
    }

    /* ---------- Inspector ---------- */

    function renderInspector() {
        if (state.editing) return;
        const inspector = $("#insp-body");
        if (state.graph.on) {
            if (!$("#gside")) inspector.innerHTML = '<div id="gside"></div>';
            return;
        }
        if (!cards().length) {
            inspector.innerHTML = "";
            return;
        }
        const visible = QE.filters.visibleIndices();
        const position = visible.indexOf(state.cur) + 1;
        inspector.innerHTML =
            `<div class="bar">` +
            `<button data-action="card-prev" title="Previous card">←</button>` +
            `<button data-action="card-next" title="Next card">→</button>` +
            `<button data-action="card-link" title="Copy a link to this card">Copy link</button>` +
            `<span class="hint">${position ? position + " / " + visible.length : "not in filter"}</span>` +
            `<span class="sp"></span>` +
            (QE.mode.isSandbox()
                ? `<button data-action="card-edit">Edit</button>` +
                  `<button data-action="card-duplicate">Duplicate</button>` +
                  `<button data-action="card-send">Copy / move…</button>` +
                  `<button data-action="card-delete" class="dng">Delete</button>`
                : `<span class="hint ro-note">Verified · read-only</span>` +
                  `<button data-action="card-edit" title="Switch to the Sandbox to edit this card">Edit in Sandbox…</button>`) +
            `</div>` +
            QE.cardView.render(card());
    }

    /* ---------- Navigation ---------- */

    function selectCard(i) {
        state.cur = i;
        $$("#pane [data-i]").forEach((el) => el.classList.toggle("on", +el.dataset.i === state.cur));
        renderInspector();
        QE.router.sync();
        /* Small screens: show the card in the bottom sheet */
        if (QE.responsive.isCompact()) QE.responsive.setSheetOpen(true);
    }

    function go(i) {
        if (!confirmDiscard()) return;
        state.editing = false;
        state.cur = Math.max(0, Math.min(i, cards().length - 1));
        if (state.graph.on && cards()[state.cur]) state.graph.focus = graphKey(state.data.active, cards()[state.cur].id);
        QE.app.render();
    }

    /* Previous / next card in the current (sorted, filtered) order */
    function step(delta) {
        const visible = sortedVisible(QE.filters.visibleIndices());
        if (!visible.length) return;
        const position = visible.indexOf(state.cur);
        const next = position < 0
            ? (delta > 0 ? 0 : visible.length - 1)
            : (position + delta + visible.length) % visible.length;
        go(visible[next]);
    }

    function goToId(id) {
        const index = cards().findIndex((x) => x.id === id);
        if (index >= 0) go(index);
    }

    /* ---------- Wiring ---------- */

    function bind() {
        const pane = $("#pane");

        pane.addEventListener("click", (e) => {
            if (state.editing || state.graph.on) return;
            const item = e.target.closest("[data-i]");
            if (item) selectCard(+item.dataset.i);
        });

        pane.addEventListener("change", (e) => {
            if (e.target.id === "bsort") {
                browse.sort = e.target.value;
                QE.app.render();
            }
        });

        /* Double-click a tile / row to edit it */
        pane.addEventListener("dblclick", (e) => {
            if (state.editing || state.graph.on) return;
            const item = e.target.closest("[data-i]");
            if (item) {
                state.cur = +item.dataset.i;
                QE.editor.edit();
            }
        });

        QE.actions.register({
            "browse-view": (el) => { browse.view = el.dataset.view; QE.app.render(); },
            "browse-direction": () => { browse.dir *= -1; QE.app.render(); },
            "browse-more": () => { browse.limit += QE.config.BROWSE_PAGE_SIZE; QE.app.render(); },
            "browse-sort": (el) => {
                const key = el.dataset.s;
                if (browse.sort === key) browse.dir *= -1;
                else {
                    browse.sort = key;
                    browse.dir = 1;
                }
                QE.app.render();
            },
            "card-prev": () => step(-1),
            "card-next": () => step(1),
            "goto-card": (el) => goToId(el.dataset.id)
        });
    }

    QE.browse = Object.freeze({ render, renderInspector, selectCard, go, step, goToId, bind });
})();
