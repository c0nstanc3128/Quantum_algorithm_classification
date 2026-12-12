/*
 * config.js — static configuration: storage keys, data location,
 * classification axes, colour palettes, card fields, sorts and export formats.
 */
(() => {
    const QE = window.QuantumEditor;

    /* ---------- Storage and data ---------- */

    const STORAGE = Object.freeze({
        /* Sandbox decks (js/mode.js) */
        decks: "quantum-cards-v3",
        legacyDecks: "quantum-cards-v2",
        ui: "qc-ui",
        /* "verified" or "sandbox" (js/mode.js) */
        mode: "quantum-cards-mode",
        /* "light" or "dark"; also read by js/theme-init.js */
        theme: "qc-theme"
    });

    /* This page lives in Quantum_cards/: repository files are one level up. */
    const DATA_ROOT = "../";
    const DEFAULT_DATA_FILE = "quantum_algorithm_cards_v5_merged.json";
    const DEFAULT_DATA_URL = DATA_ROOT + DEFAULT_DATA_FILE;

    const BROWSE_PAGE_SIZE = 300;

    /* ---------- Community submissions & tickets (GitHub issues) ---------- */

    const REPOSITORY = "c0nstanc3128/Quantum_algorithm_classification";
    const REPOSITORY_URL = `https://github.com/${REPOSITORY}`;

    const COMMUNITY = Object.freeze({
        /* Public list of open issues, shown under "Recent submissions & tickets" */
        issuesApi: `https://api.github.com/repos/${REPOSITORY}/issues`,
        /* Pre-filled "New issue" form, opened in a new tab on submit */
        newIssueUrl: `${REPOSITORY_URL}/issues/new`,
        /* GitHub rejects very long URLs: longer attachments are truncated */
        maxAttachment: 6000,
        /* Card search results shown at once */
        maxResults: 40,
        /* Issues fetched for the recent list */
        recentCount: 20
    });

    /* ---------- Hardware platforms ---------- */

    const PLATFORMS = ["superconducting", "trapped_ion", "neutral_atom", "photonic", "silicon_spin", "topological"];

    const PLATFORM_LABELS = {
        superconducting: "Superconducting",
        trapped_ion: "Trapped ions",
        neutral_atom: "Neutral atoms",
        photonic: "Photonic",
        silicon_spin: "Silicon spin",
        topological: "Topological"
    };

    /* Strength of a real-hardware run (resource estimates are not runs). */
    const RUN_RANK = { demonstrated: 2, toy_demo: 1 };

    /* ---------- Classification axes (a key may be a dotted path into the card) ---------- */

    /* The 7 main axes: also used for "shared tags" graph edges. */
    const MAIN_AXES = [
        ["category", "Category"],
        ["technique", "Technique"],
        ["speedup_class", "Speedup class"],
        ["complexity_framework", "Complexity framework"],
        ["application_domain", "Application domain"],
        ["hardware_regime", "Hardware regime"],
        ["computational_model", "Computational model"]
    ];

    const AXES = [
        ...MAIN_AXES,
        ["regime_classification.regime_status", "Regime status"],
        ["regime_classification.regime_confidence", "Regime confidence"],
        ["regime_classification.regime_basis", "Regime basis"],
        ["regime_classification.structure_clue.code", "Structure clue"],
        ["regime_classification.changed_from_v4", "Regime changed vs v4"],
        ["hardware.evidence_max", "Best hardware evidence"],
        ["hardware.platforms_tested", "HW · Platforms tested"],
        ...PLATFORMS.map((p) => ["hardware.platforms." + p + ".evidence", "HW · " + PLATFORM_LABELS[p]])
    ];

    const NONE = "(none)";

    /* ---------- Fixed colours and orders for ordinal axes ---------- */

    const PALETTES = {
        regime: {
            NISQ: "#2f9e44", EFTQC: "#f59f00", FTQC: "#e03131", "Hors portes": "#7950f2", "Sans objet": "#adb5bd",
            "NISQ / hybrid": "#66a80f", "Early FT": "#f59f00", Analog: "#7950f2"
        },
        evidence: { demonstrated: "#2f9e44", toy_demo: "#1c7ed6", resource_estimate: "#f59f00", none_found: "#adb5bd" },
        conf: { "élevée": "#2f9e44", moyenne: "#f59f00", faible: "#e03131", high: "#2f9e44", medium: "#f59f00", low: "#e03131" },
        status: { clair: "#2f9e44", "frontière": "#f59f00", plage: "#1c7ed6", provisoire: "#e8590c", "hors échelle": "#adb5bd" },
        bool: { "true": "#e8590c", "false": "#adb5bd" },
        plat: {
            Superconducting: "#1c7ed6", "Trapped ions": "#ae3ec9", "Neutral atoms": "#0ca678", Photonic: "#f59f00",
            "Silicon spin": "#868e96", Topological: "#e64980", "Other platform": "#a0522d", Several: "#2f9e44", "Not tested": "#ced4da"
        }
    };

    const ORDERS = {
        regime: ["NISQ", "NISQ / hybrid", "EFTQC", "Early FT", "FTQC", "Analog", "Hors portes", "Sans objet"],
        evidence: ["demonstrated", "toy_demo", "resource_estimate", "none_found"],
        conf: ["élevée", "high", "moyenne", "medium", "faible", "low"],
        status: ["clair", "frontière", "plage", "provisoire", "hors échelle"],
        bool: ["true", "false"],
        plat: ["Superconducting", "Trapped ions", "Neutral atoms", "Photonic", "Silicon spin", "Topological", "Other platform", "Several", "Not tested"]
    };

    const CONFIDENCE_RANK = { high: 3, medium: 2, low: 1 };

    /* ---------- Editable card fields: [path, label, input type] ---------- */
    /* types: text | num | area (textarea) | list (one per line) | refs (title | locator) | cat (datalist) | sel (confidence) */

    const FIELDS = [
        ["id", "ID", "text"],
        ["name", "Name", "text"],
        ["aliases", "Aliases (one per line)", "list"],
        ["category", "Category", "cat"],
        ["subcategory", "Subcategory", "text"],
        ["technique", "Axis · Technique", "text"],
        ["speedup_class", "Axis · Speedup class", "text"],
        ["complexity_framework", "Axis · Complexity framework", "text"],
        ["application_domain", "Axis · Application domain", "text"],
        ["hardware_regime", "Axis · Hardware regime", "text"],
        ["computational_model", "Axis · Computational model", "text"],
        ["year", "Year", "num"],
        ["authors", "Authors (one per line)", "list"],
        ["problem", "Problem", "area"],
        ["mechanism", "Mechanism", "area"],
        ["primitives", "Primitives (one per line)", "list"],
        ["input_model", "Input model", "text"],
        ["quantum_complexity", "Quantum complexity", "text"],
        ["classical_baseline", "Classical baseline", "text"],
        ["speedup.type", "Speedup type", "text"],
        ["speedup.proven", "Speedup proven (true / false / conditional…)", "text"],
        ["speedup.note", "Speedup note", "area"],
        ["hardware_era", "Hardware era", "text"],
        ["status", "Status", "text"],
        ["caveats", "Caveats (one per line)", "list"],
        ["open_questions", "Open questions (one per line)", "list"],
        ["applications", "Applications (one per line)", "list"],
        ["related", "Related card IDs (one per line)", "list"],
        ["references", "References (one per line: title | locator)", "refs"],
        ["evidence_basis", "Evidence basis", "text"],
        ["confidence", "Confidence", "sel"],
        ["regime_classification.regime_status", "Regime · status (clair / frontière / plage / provisoire / hors échelle)", "text"],
        ["regime_classification.regime_basis", "Regime · basis", "text"],
        ["regime_classification.regime_confidence", "Regime · confidence (élevée / moyenne / faible)", "text"],
        ["regime_classification.justification", "Regime · justification", "area"],
        ["hardware.evidence_max", "Hardware · best evidence (demonstrated / toy_demo / resource_estimate / none_found)", "text"]
    ];

    /* ---------- Browse view ---------- */

    const SORTS = [
        ["name", "Name"],
        ["category", "Category"],
        ["technique", "Technique"],
        ["speedup_class", "Speedup class"],
        ["hardware_regime", "Hardware regime"],
        ["evidence", "HW evidence"],
        ["year", "Year"],
        ["confidence", "Confidence"],
        ["status", "Status"],
        ["links", "Links"],
        ["complete", "Completeness"]
    ];

    const TABLE_COLUMNS = [
        ["name", "Name"],
        ["category", "Category"],
        ["technique", "Technique"],
        ["speedup_class", "Speedup class"],
        ["hardware_regime", "Regime"],
        ["evidence", "HW evidence"],
        ["year", "Year"],
        ["confidence", "Confidence"],
        ["proven", "Proven"],
        ["status", "Status"],
        ["links", "Links"],
        ["complete", "Complete"]
    ];

    /* ---------- Export: key → [label, extension, MIME type] ---------- */

    const EXPORT_FORMATS = {
        json: ["JSON (re-importable)", "json", "application/json"],
        jsonl: ["JSON Lines (one card per line)", "jsonl", "application/x-ndjson"],
        csv: ["CSV (spreadsheet)", "csv", "text/csv"],
        md: ["Markdown", "md", "text/markdown"],
        html: ["HTML (standalone, printable)", "html", "text/html"]
    };

    QE.config = Object.freeze({
        STORAGE,
        DATA_ROOT,
        DEFAULT_DATA_FILE,
        DEFAULT_DATA_URL,
        BROWSE_PAGE_SIZE,
        COMMUNITY,
        REPOSITORY_URL,
        PLATFORMS,
        PLATFORM_LABELS,
        RUN_RANK,
        MAIN_AXES,
        AXES,
        NONE,
        PALETTES,
        ORDERS,
        CONFIDENCE_RANK,
        FIELDS,
        SORTS,
        TABLE_COLUMNS,
        EXPORT_FORMATS
    });
})();
