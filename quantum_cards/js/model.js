/*
 * model.js — domain logic on cards: axis values, colours, completeness,
 * sorting keys and tags. No DOM access.
 */
(() => {
    const QE = window.QuantumEditor;
    const { get, has } = QE.utils;
    const {
        AXES, PLATFORMS, PLATFORM_LABELS, RUN_RANK, PALETTES, ORDERS, NONE, CONFIDENCE_RANK
    } = QE.config;
    const { deck, cards } = QE.store;

    /* ---------- Axes ---------- */

    const axisLabel = (key) => (AXES.find((axis) => axis[0] === key) || [key, key])[1];

    /* Name of the fixed palette / order used by an axis, or null (evenly spread hues). */
    function paletteOf(key) {
        if (/platforms_tested$/.test(key)) return "plat";
        if (/hardware_regime$/.test(key)) return "regime";
        if (/evidence(_max)?$/.test(key)) return "evidence";
        if (/confidence$/.test(key)) return "conf";
        if (/regime_status$/.test(key)) return "status";
        if (/changed_from_v4$/.test(key)) return "bool";
        return null;
    }

    /* Platform(s) with the strongest real-hardware run (demonstrated > toy_demo). */
    function bestPlatforms(card) {
        const hardware = card.hardware;
        if (!hardware?.platforms) return null;
        const candidates = [
            ...PLATFORMS.map((p) => [RUN_RANK[hardware.platforms[p]?.evidence] || 0, PLATFORM_LABELS[p]]),
            ...(hardware.other_platforms || []).map((o) => [RUN_RANK[o.evidence] || 0, o.platform || "Other platform"])
        ];
        const best = Math.max(0, ...candidates.map((c) => c[0]));
        return best ? [...new Set(candidates.filter((c) => c[0] === best).map((c) => c[1]))] : [];
    }

    /* Virtual axis "HW · Platforms tested". */
    function testedPlatform(card) {
        const winners = bestPlatforms(card);
        if (!winners) return undefined;
        if (!winners.length) return "Not tested";
        if (winners.length > 1) return "Several";
        return PLATFORMS.some((p) => PLATFORM_LABELS[p] === winners[0]) ? winners[0] : "Other platform";
    }

    /* Value of a card on an axis, as a string (undefined when empty). */
    function axisValue(card, key) {
        if (key === "hardware.platforms_tested") return testedPlatform(card);
        const value = get(card, key);
        return value == null || value === "" ? undefined : String(value);
    }

    /* Sort axis values by their fixed order first, then naturally. */
    function sortValues(key, values) {
        const order = ORDERS[paletteOf(key)] || [];
        return [...values].sort((a, b) => {
            const i = order.indexOf(a);
            const j = order.indexOf(b);
            return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || String(a).localeCompare(String(b), undefined, { numeric: true });
        });
    }

    function colorFor(key, value, values) {
        if (value == null || value === NONE) return "#999";
        const palette = PALETTES[paletteOf(key)];
        if (palette && palette[value]) return palette[value];
        const index = values ? values.indexOf(value) : -1;
        return index < 0 ? "#999" : `hsl(${Math.round((210 + index * 360 / values.length) % 360)} 65% 55%)`;
    }

    const orderIndex = (key, value) => {
        const index = (ORDERS[paletteOf(key)] || []).indexOf(value);
        return index < 0 ? 99 : index;
    };

    /* ---------- Completeness: which key fields are filled ---------- */

    const COMPLETENESS = [
        ["Problem", (a) => has(a.problem)],
        ["Mechanism", (a) => has(a.mechanism)],
        ["Quantum complexity", (a) => has(a.quantum_complexity)],
        ["Classical baseline", (a) => has(a.classical_baseline)],
        ["Speedup note", (a) => has(a.speedup?.note)],
        ["Caveats", (a) => has(a.caveats)],
        ["Open questions", (a) => has(a.open_questions)],
        ["Applications", (a) => has(a.applications)],
        ["Related cards", (a) => has(a.related)],
        ["References", (a) => has(a.references)],
        ["Primary reference", (a) =>
            has(a.references) &&
            !a.references.every((r) => /\breview\b/i.test(r.title || "")) &&
            !(a.corrections_v4 || []).some((c) => /primary paper still to add/i.test(c))],
        ["Final regime (not provisional)", (a) =>
            !!a.regime_classification && a.regime_classification.regime_status !== "provisoire"]
    ];

    function completeness(card) {
        const missing = COMPLETENESS.filter(([, isFilled]) => !isFilled(card)).map(([label]) => label);
        return { n: COMPLETENESS.length - missing.length, t: COMPLETENESS.length, miss: missing };
    }

    const completenessColor = (c) => (c.n >= c.t - 2 ? "#2f9e44" : c.n >= c.t - 5 ? "#f08c00" : "#e03131");

    /* ---------- Sorting key for the browse view ---------- */

    function sortValue(card, key) {
        switch (key) {
            case "complete": return completeness(card).n;
            case "links": return (card.related || []).length;
            case "confidence": return CONFIDENCE_RANK[card.confidence] || 0;
            case "proven": return String(card.speedup?.proven);
            case "evidence": return orderIndex("hardware.evidence_max", get(card, "hardware.evidence_max"));
            case "hardware_regime": return orderIndex(key, card[key]);
            default: return card[key];
        }
    }

    /* ---------- Tags: "axis::value" ---------- */

    const tagKey = (axis, value) => axis + "::" + value;

    const tagLabel = (tag) => {
        const [key, value] = tag.split("::");
        return axisLabel(key) + ": " + value;
    };

    const cardTags = (card, axes = AXES) =>
        new Set(axes.map(([key]) => {
            const value = axisValue(card, key);
            return value ? tagKey(key, value) : null;
        }).filter(Boolean));

    /* Graph node key: "deckIndex:cardId" */
    const graphKey = (deckIndex, id) => deckIndex + ":" + id;

    /* ---------- Deck helpers ---------- */

    function uniqueId(base, targetDeck) {
        let id = base;
        let n = 2;
        while (targetDeck.algorithms.some((card) => card.id === id)) id = base + "-" + n++;
        return id;
    }

    const categories = () =>
        [...new Set([...Object.keys(deck().categories || {}), ...cards().map((a) => a.category).filter(Boolean)])].sort();

    QE.model = Object.freeze({
        axisLabel,
        paletteOf,
        bestPlatforms,
        axisValue,
        sortValues,
        colorFor,
        COMPLETENESS,
        completeness,
        completenessColor,
        sortValue,
        tagKey,
        tagLabel,
        cardTags,
        graphKey,
        uniqueId,
        categories
    });
})();
