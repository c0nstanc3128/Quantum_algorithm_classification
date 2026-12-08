/*
 * filters.js — unified filters (tags, year, confidence, evidence, search)
 * shared by the browse list and the graph: filter panel (#fp),
 * "Find a tag" search and the bar of active filters (#active-filters).
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc } = QE.utils;
    const { AXES } = QE.config;
    const state = QE.state;
    const { cards } = QE.store;
    const { axisLabel, axisValue, cardTags, sortValues, paletteOf, colorFor, tagKey, tagLabel } = QE.model;

    const filters = state.filters;

    /* Panel inputs of the simple filters */
    const FIELD_INPUTS = { ymin: "#fy0", ymax: "#fy1", proven: "#fpr", rel: "#frl", refs: "#frf", status: "#fst" };
    const PROVEN_LABELS = { true: "proven", false: "not proven", other: "conditional / other" };
    const RELATED_LABELS = { yes: "Has related links", no: "No related links" };
    const REFERENCE_LABELS = { yes: "Has references", no: "No references" };

    /* ---------- Matching ---------- */

    function tagsMatch(card) {
        if (!filters.tags.size) return true;
        const tags = cardTags(card);
        const selected = [...filters.tags];
        return filters.mode === "all" ? selected.every((t) => tags.has(t)) : selected.some((t) => tags.has(t));
    }

    function otherFiltersMatch(card) {
        const year = card.year;
        if (filters.ymin !== "" && (year == null || year < +filters.ymin)) return false;
        if (filters.ymax !== "" && (year == null || year > +filters.ymax)) return false;

        if (filters.conf.size && !filters.conf.has(card.confidence)) return false;

        const proven = card.speedup?.proven;
        if (filters.proven === "true" && proven !== true) return false;
        if (filters.proven === "false" && proven !== false) return false;
        if (filters.proven === "other" && (proven === true || proven === false)) return false;

        const hasRelated = !!card.related?.length;
        const hasRefs = !!card.references?.length;
        if ((filters.rel === "yes" && !hasRelated) || (filters.rel === "no" && hasRelated)) return false;
        if ((filters.refs === "yes" && !hasRefs) || (filters.refs === "no" && hasRefs)) return false;

        if (filters.status && !String(card.status || "").toLowerCase().includes(filters.status.toLowerCase())) return false;

        /* Header: axis / value selects and full-text search */
        const value = $("#cat").value;
        const axis = $("#ax").value || "category";
        if (value && axisValue(card, axis) !== value) return false;

        const query = $("#q").value.toLowerCase();
        if (query && !JSON.stringify(card).toLowerCase().includes(query)) return false;

        return true;
    }

    const passes = (card) => tagsMatch(card) && otherFiltersMatch(card);

    /* Indices (in the current deck) of the cards that pass the filters. */
    const visibleIndices = () => cards().map((card, i) => i).filter((i) => passes(cards()[i]));

    /* Cards the filter panel counts: every deck when the graph shows all decks. */
    const scopeCards = () =>
        state.graph.on && state.graph.scope === "all"
            ? state.data.decks.flatMap((d) => d.algorithms)
            : cards();

    /* ---------- Active filters: one removable item per filter ---------- */

    function activeItems() {
        const items = [];
        const value = $("#cat").value;
        if (value) items.push({ kind: "axis", label: axisLabel($("#ax").value || "category") + ": " + value });
        const query = $("#q").value;
        if (query) items.push({ kind: "search", label: `Search: “${query}”` });
        filters.tags.forEach((tag) => items.push({ kind: "tag", value: tag, label: tagLabel(tag) }));
        if (filters.ymin !== "") items.push({ kind: "ymin", label: `Year ≥ ${filters.ymin}` });
        if (filters.ymax !== "") items.push({ kind: "ymax", label: `Year ≤ ${filters.ymax}` });
        if (filters.conf.size) items.push({ kind: "conf", label: "Confidence: " + [...filters.conf].join(", ") });
        if (filters.proven) items.push({ kind: "proven", label: "Speedup: " + PROVEN_LABELS[filters.proven] });
        if (filters.rel) items.push({ kind: "rel", label: RELATED_LABELS[filters.rel] });
        if (filters.refs) items.push({ kind: "refs", label: REFERENCE_LABELS[filters.refs] });
        if (filters.status) items.push({ kind: "status", label: `Status contains “${filters.status}”` });
        return items;
    }

    const activeCount = () => activeItems().length;
    const isActive = () => activeCount() > 0;

    function remove(kind, value) {
        switch (kind) {
            case "tag":
                filters.tags.delete(value);
                break;
            case "axis":
                $("#cat").value = "";
                break;
            case "search":
                $("#q").value = "";
                break;
            case "conf":
                filters.conf.clear();
                $$("#fp [data-c]").forEach((checkbox) => { checkbox.checked = false; });
                break;
            default:
                filters[kind] = "";
                $(FIELD_INPUTS[kind]).value = "";
        }
        changed();
    }

    /* ---------- Rendering ---------- */

    function chipsHtml(list) {
        const query = state.tagQuery.trim().toLowerCase();

        return AXES.map(([key, label]) => {
            const counts = {};
            list.forEach((card) => {
                const value = axisValue(card, key);
                if (value) counts[value] = (counts[value] || 0) + 1;
            });
            const ordered = paletteOf(key);
            let values = ordered
                ? sortValues(key, Object.keys(counts)).map((v) => [v, counts[v]])
                : Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

            /* "Find a tag": keep the whole axis if its name matches, else only matching values */
            if (query && !label.toLowerCase().includes(query)) {
                values = values.filter(([value]) => value.toLowerCase().includes(query));
            }
            if (!values.length) return "";

            const chips = values.map(([value, count]) => {
                const tag = tagKey(key, value);
                const swatch = ordered ? `<span class="sw" style="background:${colorFor(key, value)}"></span>` : "";
                const selected = filters.tags.has(tag);
                return `<button type="button" class="chip ${selected ? "on" : ""}" data-t="${esc(tag)}" aria-pressed="${selected}">${swatch}${esc(value)} <small>${count}</small></button>`;
            }).join("");

            const open = query || filters.open[key];
            return `<details data-ax="${key}" ${open ? "open" : ""}><summary>${label} <small>(${values.length})</small></summary>${chips}</details>`;
        }).join("");
    }

    function renderActiveBar(items) {
        const bar = $("#active-filters");
        bar.hidden = !items.length;
        bar.innerHTML = items.length
            ? items.map((item) =>
                `<button type="button" class="chip on" data-action="filter-remove" data-kind="${item.kind}" data-value="${esc(item.value || "")}" title="Remove this filter">` +
                `${esc(item.label)}<span class="chip-x" aria-hidden="true">✕</span></button>`
            ).join("") + '<button type="button" class="link-btn" data-action="filters-clear">Clear all</button>'
            : "";
    }

    function refresh() {
        const list = scopeCards();
        const passing = list.filter(passes).length;
        const items = activeItems();
        const query = state.tagQuery.trim();

        $("#fchips").innerHTML = chipsHtml(list) || (query
            ? `<span class="hint">No tag matches “${esc(query)}”.</span>`
            : '<span class="hint">No classification values yet — fill in category / axes on your cards.</span>');

        $("#fsum").innerHTML = `<b>${passing}</b> of ${list.length} cards pass`;
        $("#fp-apply").textContent = `Show ${passing} card${passing === 1 ? "" : "s"}`;
        renderActiveBar(items);

        const button = $("#fbtn");
        button.textContent = "Filters" + (items.length ? ` (${items.length})` : "");
        button.className = items.length ? "tb pri" : "tb";
    }

    /* ---------- Changes ---------- */

    function changed() {
        QE.app.render();
        if (state.graph.on) QE.graphView.update();
    }

    function syncChips() {
        $$("[data-t]").forEach((chip) => chip.classList.toggle("on", filters.tags.has(chip.dataset.t)));
    }

    function toggleTag(tag) {
        if (filters.tags.has(tag)) filters.tags.delete(tag);
        else filters.tags.add(tag);
        syncChips();
        changed();
    }

    function clear() {
        filters.tags.clear();
        filters.conf.clear();
        Object.assign(filters, { ymin: "", ymax: "", proven: "", rel: "", refs: "", status: "" });
        Object.values(FIELD_INPUTS).forEach((selector) => { $(selector).value = ""; });
        $$("#fp [data-c]").forEach((checkbox) => { checkbox.checked = false; });
        $("#q").value = "";
        $("#cat").value = "";
        changed();
    }

    /* ---------- Wiring ---------- */

    function bind() {
        $("#fbtn").addEventListener("click", QE.responsive.toggleFilters);
        $("#fmode").addEventListener("change", (e) => { filters.mode = e.target.value; changed(); });
        $("#fy0").addEventListener("input", (e) => { filters.ymin = e.target.value; changed(); });
        $("#fy1").addEventListener("input", (e) => { filters.ymax = e.target.value; changed(); });
        $("#fst").addEventListener("input", (e) => { filters.status = e.target.value; changed(); });
        $("#fpr").addEventListener("change", (e) => { filters.proven = e.target.value; changed(); });
        $("#frl").addEventListener("change", (e) => { filters.rel = e.target.value; changed(); });
        $("#frf").addEventListener("change", (e) => { filters.refs = e.target.value; changed(); });
        $$("#fp [data-c]").forEach((checkbox) => {
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) filters.conf.add(checkbox.dataset.c);
                else filters.conf.delete(checkbox.dataset.c);
                changed();
            });
        });
        $("#fclr").addEventListener("click", clear);

        /* Narrow the tag chips while typing */
        $("#ftag").addEventListener("input", (e) => {
            state.tagQuery = e.target.value;
            refresh();
        });

        /* Remember which axis groups are expanded (not the ones opened by a tag search) */
        $("#fchips").addEventListener("toggle", (e) => {
            if (e.target.dataset?.ax && !state.tagQuery.trim()) filters.open[e.target.dataset.ax] = e.target.open;
        }, true);

        /* Any tag chip (panel or graph legend) toggles its tag */
        document.addEventListener("click", (e) => {
            const chip = e.target.closest("[data-t]");
            if (chip) toggleTag(chip.dataset.t);
        });

        /* Header search and axis / value selects */
        $("#q").addEventListener("input", changed);
        $("#cat").addEventListener("change", changed);
        $("#ax").addEventListener("change", () => {
            $("#cat").value = "";
            changed();
        });

        QE.actions.register({
            "filter-remove": (el) => remove(el.dataset.kind, el.dataset.value),
            "filters-clear": clear
        });
    }

    QE.filters = Object.freeze({
        passes,
        visibleIndices,
        isActive,
        refresh,
        changed,
        toggleTag,
        remove,
        clear,
        bind
    });
})();
