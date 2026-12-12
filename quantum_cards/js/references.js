/*
 * references.js — "References" tab: every source cited by the cards.
 *
 * The list is rebuilt from the cards each time the tab is shown, so adding,
 * editing or deleting a card (or switching Verified / Sandbox) updates it.
 * Three kinds of sources are collected and merged when they point to the
 * same paper (a shared DOI, arXiv / ePrint id, URL or title):
 *   card        card.references            {title, locator, url, links}
 *   regime      regime_classification.sources {id, title, authors, year, url, journal}
 *   hardware    hardware.platforms.*.entries / other_platforms {reference, url, links, scale, year}
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc } = QE.utils;
    const { PLATFORMS, PLATFORM_LABELS } = QE.config;
    const state = QE.state;

    const KINDS = {
        card: "Card reference",
        regime: "Regime classification",
        hardware: "Hardware demonstration"
    };

    /* Sources used to build the collection as a whole (see Sources.md) */
    const GENERAL_SOURCES = [
        { title: "Quantum Algorithm Zoo (Stephen Jordan)", url: "https://quantumalgorithmzoo.org" }
    ];

    let root = null;
    let lastSignature = "";
    let records = [];

    const q = (selector) => $(selector, root);

    /* ---------- Collecting ---------- */

    /*
     * Identifiers of a source: every DOI, arXiv id and IACR ePrint id found in its
     * URL / locator / links, its canonical URL and its title. Two sources sharing
     * any identifier are the same paper (e.g. one cited with a DOI, one with arXiv).
     */
    function identifiersOf(source) {
        const text = [source.url, source.locator, ...(source.links || []).map((l) => l?.url)].filter(Boolean).join(" ");
        const ids = new Set();
        for (const m of text.matchAll(/10\.\d{4,9}\/[^\s;,)]+/g)) ids.add("doi:" + m[0].replace(/\.$/, "").toLowerCase());
        for (const m of text.matchAll(/arxiv(?:\.org\/(?:abs|pdf)\/|:\s*)((?:\d{4}\.\d{4,5})|(?:[a-z-]+(?:\.[a-z]{2})?\/\d{7}))/gi)) {
            ids.add("arxiv:" + m[1].toLowerCase());
        }
        for (const m of text.matchAll(/\b(?:quant-ph|math|cs|cond-mat|hep-th|physics)\/\d{7}\b/gi)) ids.add("arxiv:" + m[0].toLowerCase());
        for (const m of text.matchAll(/eprint(?:\.iacr\.org\/|\s*:?\s*)(\d{4}\/\d{3,5})/gi)) ids.add("eprint:" + m[1]);
        if (source.url) ids.add("url:" + source.url.toLowerCase().replace(/^http:/, "https:").replace(/\/+$/, ""));
        /* Titles identify a paper only when they are real titles, not hardware descriptions */
        const title = String(source.title || "").trim().toLowerCase().replace(/\s+/g, " ");
        if (title.length > 20 && !source.titleFromScale) ids.add("title:" + title);
        if (!ids.size) ids.add("loc:" + String(source.locator || source.title || "").trim().toLowerCase());
        return [...ids];
    }

    /* Merge the sources of one paper, keeping the most complete value of each field */
    function mergeGroup(entries) {
        const ref = { title: "", titleFromScale: false, authors: [], year: null, journal: "", url: "", locator: "", links: [], kinds: new Set(), citedBy: [] };
        entries.forEach(({ source, kind, citer }) => {
            if (source.title && (!ref.title || (ref.titleFromScale && !source.titleFromScale))) {
                ref.title = source.title;
                ref.titleFromScale = !!source.titleFromScale;
            }
            if (source.authors?.length && !ref.authors.length) ref.authors = source.authors;
            if (source.year && !ref.year) ref.year = source.year;
            if (source.journal && !ref.journal) ref.journal = source.journal;
            if (source.url && !ref.url) ref.url = source.url;
            if (source.locator && String(source.locator).length > ref.locator.length) ref.locator = String(source.locator);
            (source.links || []).forEach((l) => {
                if (l?.url && !ref.links.some((x) => x.url === l.url)) ref.links.push(l);
            });
            ref.kinds.add(kind);
            if (!ref.citedBy.some((c) => c.d === citer.d && c.i === citer.i)) ref.citedBy.push(citer);
        });
        return ref;
    }

    function collect() {
        const entries = [];
        const add = (source, kind, citer) => entries.push({ source, kind, citer, ids: identifiersOf(source) });

        state.data.decks.forEach((deck, d) => {
            deck.algorithms.forEach((card, i) => {
                const citer = { d, i, name: card.name || card.id, deck: deck.name };

                (card.references || []).forEach((r) => {
                    if (!r) return;
                    if (typeof r === "string") add({ title: r, locator: r }, "card", citer);
                    else add({ title: r.title, locator: r.locator, url: r.url, links: r.links }, "card", citer);
                });

                (card.regime_classification?.sources || []).forEach((s) => {
                    if (!s) return;
                    add({
                        title: s.title || s.id,
                        authors: s.authors,
                        year: s.year,
                        journal: s.journal,
                        url: s.url,
                        locator: s.id
                    }, "regime", citer);
                });

                const hardware = card.hardware || {};
                const hardwareEntry = (e, platform) => {
                    if (!e || !(e.reference || e.url)) return;
                    add({
                        title: e.scale ? `${platform}: ${e.scale}` : "",
                        titleFromScale: true,
                        year: e.year,
                        url: e.url,
                        locator: e.reference,
                        links: e.links
                    }, "hardware", citer);
                };
                PLATFORMS.forEach((p) => {
                    (hardware.platforms?.[p]?.entries || []).forEach((e) => hardwareEntry(e, PLATFORM_LABELS[p]));
                });
                (hardware.other_platforms || []).forEach((o) => hardwareEntry(o, o.platform || "Other platform"));
            });
        });

        /* Union-find: entries sharing an identifier end up in the same group */
        const parent = entries.map((_, i) => i);
        const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
        const owner = new Map();
        entries.forEach((entry, i) => {
            entry.ids.forEach((id) => {
                if (owner.has(id)) parent[find(i)] = find(owner.get(id));
                else owner.set(id, i);
            });
        });
        const groups = new Map();
        entries.forEach((entry, i) => {
            const r = find(i);
            if (!groups.has(r)) groups.set(r, []);
            groups.get(r).push(entry);
        });

        return [...groups.values()].map(mergeGroup).map((ref) => ({
            ...ref,
            title: ref.title || ref.locator || ref.url,
            citedBy: ref.citedBy.sort((a, b) => a.name.localeCompare(b.name))
        }));
    }

    /* ---------- Rendering ---------- */

    function referenceHtml(ref) {
        const { external, locatorLinks } = QE.cardView;
        const authors = ref.authors.length
            ? esc(ref.authors.slice(0, 4).join(", ")) + (ref.authors.length > 4 ? " et al." : "")
            : "";
        const meta = [authors, ref.journal ? esc(ref.journal) : "", ref.year ? esc(ref.year) : ""].filter(Boolean).join(" · ");
        const locator = ref.locator || ref.links.length ? locatorLinks(ref.locator, ref.links) : "";
        const kinds = [...ref.kinds].map((k) => `<span class="pill ref-kind ref-${k}">${KINDS[k]}</span>`).join("");
        const citedBy = ref.citedBy.map((c) =>
            `<a class="rel" data-action="ref-open-card" data-deck="${c.d}" data-card-index="${c.i}"` +
            (state.data.decks.length > 1 ? ` title="Deck: ${esc(c.deck)}"` : "") +
            `>${esc(c.name)}</a>`
        ).join(", ");

        return `<li class="ref">` +
            `<div class="ref-title">${ref.url ? external(ref.url, ref.title) : esc(ref.title)}</div>` +
            (meta ? `<div class="hint">${meta}</div>` : "") +
            (locator ? `<div class="ref-loc">${locator}</div>` : "") +
            `<div class="ref-foot">${kinds}<span class="hint">Cited by ${ref.citedBy.length === 1 ? "" : ref.citedBy.length + " cards: "}</span>${citedBy}</div>` +
            `</li>`;
    }

    const SORTS = {
        title: (a, b) => a.title.localeCompare(b.title),
        year: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title),
        cited: (a, b) => b.citedBy.length - a.citedBy.length || a.title.localeCompare(b.title)
    };

    function renderList() {
        const query = q("#ref-q").value.trim().toLocaleLowerCase();
        const kind = q("#ref-kind").value;
        const shown = records
            .filter((r) => !kind || r.kinds.has(kind))
            .filter((r) => !query ||
                [r.title, r.locator, r.url, r.journal, r.year, ...r.authors, ...r.citedBy.map((c) => c.name)]
                    .join(" ").toLocaleLowerCase().includes(query))
            .sort(SORTS[q("#ref-sort").value] || SORTS.title);

        const cardCount = state.data.decks.reduce((n, d) => n + d.algorithms.length, 0);
        const citing = new Set(records.flatMap((r) => r.citedBy.map((c) => `${c.d}:${c.i}`))).size;
        const collection = QE.mode.isSandbox() ? "your Sandbox" : "the verified collection";
        q("#ref-sum").innerHTML =
            `<b>${records.length}</b> references cited by <b>${citing}</b> of ${cardCount} cards in ${collection}` +
            (shown.length !== records.length ? ` · ${shown.length} shown` : "");

        q("#ref-list").innerHTML = shown.length
            ? shown.map(referenceHtml).join("")
            : `<li class="hint">${records.length ? "No reference matches." : "No card cites a reference yet."}</li>`;
    }

    /* ---------- Wiring ---------- */

    function setup(element) {
        root = element;
        q("#ref-kind").innerHTML = '<option value="">All sources</option>' +
            Object.entries(KINDS).map(([k, label]) => `<option value="${k}">${label}s</option>`).join("");
        q("#ref-general").innerHTML = GENERAL_SOURCES
            .map((s) => `<li>${QE.cardView.external(s.url, s.title)}</li>`)
            .join("");
        q("#ref-q").addEventListener("input", renderList);
        q("#ref-kind").addEventListener("change", renderList);
        q("#ref-sort").addEventListener("change", renderList);
    }

    /* Rebuilt from the cards on every display; the DOM only changes when the sources did */
    function show() {
        records = collect();
        const signature = (QE.mode.isSandbox() ? "s" : "v") + JSON.stringify(records, (k, v) => (v instanceof Set ? [...v] : v));
        if (signature === lastSignature) return;
        lastSignature = signature;
        renderList();
    }

    /* "Cited by" link: open the card in the Browse tab */
    function openCard(element) {
        const d = +element.dataset.deck;
        const i = +element.dataset.cardIndex;
        if (!state.data.decks[d]?.algorithms[i]) return;
        state.page = null;
        state.editing = false;
        state.graph.on = false;
        state.data.active = d;
        state.cur = i;
        QE.app.render();
        if (QE.responsive.isCompact()) QE.responsive.setSheetOpen(true);
    }

    QE.actions.register({ "ref-open-card": openCard });
    QE.pages.register("references", { setup, show });
})();
