/*
 * card-view.js — read-only HTML of a card (inspector, graph side panel).
 */
(() => {
    const QE = window.QuantumEditor;
    const { esc, has } = QE.utils;
    const { PLATFORMS, PLATFORM_LABELS, DATA_ROOT } = QE.config;
    const state = QE.state;
    const { deck, cards, saveUI } = QE.store;
    const { colorFor, completeness, completenessColor, bestPlatforms } = QE.model;

    /* ---------- Small HTML helpers ---------- */

    /* Pill with a coloured dot */
    const tag = (text, color) =>
        `<span class="pill"><span class="dot" style="background:${color}"></span>${esc(text)}</span>`;

    const provenTag = (proven) =>
        proven === true ? tag("proven", "#2f9e44") : proven === false ? tag("unproven", "#999") : tag(proven, "#f08c00");

    const list = (items) => (items?.length ? `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");

    const section = (title, html) => (html ? `<div class="f"><b>${title}</b>${html}</div>` : "");

    const subSection = (title, html) => (html ? `<div class="sub"><span class="hint">${title}:</span>${html}</div>` : "");

    /* Collapsible section whose open state is remembered (state.ui.open) */
    const fold = (key, title, html) =>
        html ? `<details data-k="${key}"${state.ui.open?.[key] ? " open" : ""}><summary>${title}</summary>${html}</details>` : "";

    const external = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;

    /* Large numbers as "1.23 × 10^9" */
    function formatNumber(value) {
        if (value == null || value === "") return "";
        if (typeof value !== "number") return esc(value);
        return Math.abs(value) >= 1e7 ? value.toExponential(2).replace("e+", " × 10^") : value.toLocaleString("en");
    }

    /*
     * Turn the identifiers found anywhere in a locator ("Nature 646 (2025); doi:…",
     * "arXiv:2603.22778 (preprint)", "IACR ePrint 2026/155", "https://…") into links.
     * `links` (optional, from the JSON: [{label, url}]) gives verified links; those not
     * already shown inline are appended after the locator.
     */
    const IDENTIFIER = /(https?:\/\/[^\s;]+)|((?:doi:|DOI )\s*10\.\d{4,9}\/[^\s;,)]+)|(ePrint\s*:?\s*\d{4}\/\d{3,5})|(arXiv:\s*(?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?|\b(?:quant-ph|math|cs|cond-mat|hep-th|physics)\/\d{7}\b|\b10\.\d{4,9}\/[^\s;,)]+)/g;

    function identifierUrl(match) {
        if (/^https?:/i.test(match)) return match;
        if (/^ePrint/i.test(match)) return "https://eprint.iacr.org/" + match.match(/\d{4}\/\d{3,5}/)[0];
        if (/^(doi:|DOI )/i.test(match)) return "https://doi.org/" + match.replace(/^(doi:|DOI )\s*/i, "").replace(/\.$/, "");
        if (/^10\./.test(match)) return "https://doi.org/" + match.replace(/\.$/, "");
        return "https://arxiv.org/abs/" + match.replace(/^arXiv:\s*/i, "");
    }

    function locatorLinks(locator, links = []) {
        const text = String(locator ?? "");
        const labels = new Map((links || []).map((l) => [String(l.url), String(l.label || l.url)]));
        const shown = new Set();
        let html = "";
        let last = 0;
        for (const m of text.matchAll(IDENTIFIER)) {
            const url = identifierUrl(m[0]);
            shown.add(url.toLowerCase());
            html += esc(text.slice(last, m.index)) + external(url, labels.get(url) || m[0]);
            last = m.index + m[0].length;
        }
        html += esc(text.slice(last));
        const extra = (links || []).filter((l) => /^https?:\/\//i.test(l.url) && !shown.has(String(l.url).toLowerCase()));
        if (extra.length) html += (html ? " · " : "") + extra.map((l) => external(l.url, l.label || l.url)).join(" · ");
        return html;
    }

    /*
     * Proof files: on GitHub Pages open the rendered Markdown on github.com,
     * elsewhere use the path relative to the repository root.
     */
    function proofUrl(path) {
        if (!path) return "";
        const host = location.hostname;
        const segments = location.pathname.split("/").filter(Boolean);
        if (host.endsWith(".github.io") && segments.length > 1) {
            return `https://github.com/${host.split(".")[0]}/${segments[0]}/blob/HEAD/${path}`;
        }
        return /^([a-z]+:|\/)/i.test(path) ? path : DATA_ROOT + path;
    }

    /* ---------- Merged-JSON blocks ---------- */

    function regimeHtml(card) {
        const r = card.regime_classification;
        if (!r) return "";
        const clue = r.structure_clue;
        const ops = r.ops_scale;

        const cost = ops
            ? `${formatNumber(ops.value)} ${esc(ops.unit)}${ops.scope ? " — " + esc(ops.scope) : ""}` +
              (ops.compared_unit && (ops.compared_value !== ops.value || ops.compared_unit !== ops.unit)
                  ? `<br><span class="hint">compared with the threshold as</span> ${formatNumber(ops.compared_value)} ${esc(ops.compared_unit)}`
                  : "")
            : "";

        const sources = (r.sources || []).map((s) => {
            const authors = s.authors || [];
            const who = esc(authors.slice(0, 3).join(", ")) + (authors.length > 3 ? " et al." : "");
            const link = s.url ? external(s.url, s.id || s.url) : locatorLinks(s.id);
            return `<li>${esc(s.title)} <span class="hint">(${who}${s.year ? ", " + esc(s.year) : ""} · ${esc(s.role)})</span> — ${link}</li>`;
        }).join("");

        const badges =
            tag(r.hardware_regime, colorFor("hardware_regime", r.hardware_regime)) +
            tag("status: " + r.regime_status, colorFor("regime_classification.regime_status", r.regime_status)) +
            tag("confidence: " + r.regime_confidence, colorFor("regime_classification.regime_confidence", r.regime_confidence)) +
            `<span class="pill">basis: ${esc(r.regime_basis)}</span>` +
            (r.regime_range?.length ? `<span class="pill">range: ${esc(r.regime_range.join(" – "))}</span>` : "") +
            (clue ? `<span class="pill">${esc(clue.code)} · ${esc(clue.label)}</span>` : "");

        const previous = r.changed_from_v4
            ? '<b class="changed-flag">Changed</b> from'
            : "Previous (v4/v5) label:";

        return `<div>${badges}</div>` +
            `<div class="hint">${previous} ${esc(r.previous_hardware_regime)}</div>` +
            subSection("Reference instance", esc(r.reference_instance)) +
            subSection("Published cost", cost) +
            subSection("Logical qubits", formatNumber(r.logical_qubits)) +
            subSection("Evidence", esc(r.evidence)) +
            subSection("Justification", esc(r.justification)) +
            subSection("Limits", esc(r.limits)) +
            (sources ? `<div class="sub"><span class="hint">Sources:</span><ul>${sources}</ul></div>` : "") +
            subSection("Proof file", r.proof_file ? external(proofUrl(r.proof_file), r.proof_file) : "") +
            subSection("Classified on", esc(r.classified_on));
    }

    function hardwareHtml(card) {
        const hardware = card.hardware;
        if (!hardware?.platforms) return "";
        const labels = deck().metadata?.platform_labels_fr || {};
        const evidenceColor = (value) => colorFor("hardware.evidence_max", value);

        const entry = (e) =>
            `<div class="e">${esc(e.scale)}` +
            (e.year ? ` <span class="hint">(${esc(e.year)})</span>` : "") +
            (e.implementation ? ` <span class="hint">· ${esc(e.implementation)}</span>` : "") +
            ` — ${locatorLinks(e.reference, e.links)}` +
            (e.verification === "unverified" || e.platform_unverified ? ' <span class="hint warn">(unverified)</span>' : "") +
            (e.platform_inferred ? ' <span class="hint">(platform inferred)</span>' : "") +
            (e.note ? `<div class="hint">${esc(e.note)}</div>` : "") +
            `</div>`;

        const row = (name, evidence, entries) =>
            `<tr><td>${esc(name)}</td><td>${tag(evidence, evidenceColor(evidence))}</td><td>${entries.map(entry).join("")}</td></tr>`;

        const rows =
            PLATFORMS.map((p) => {
                const platform = hardware.platforms[p];
                return platform ? row(labels[p] || PLATFORM_LABELS[p], platform.evidence, platform.entries || []) : "";
            }).join("") +
            (hardware.other_platforms || []).map((o) => row(o.platform, o.evidence, [o])).join("");

        return `<div>Best evidence: ${tag(hardware.evidence_max, evidenceColor(hardware.evidence_max))}</div>` +
            `<table class="pm">${rows}</table>` +
            (hardware.note ? `<div class="hint">${esc(hardware.note)}</div>` : "");
    }

    /* ---------- Full card ---------- */

    function render(card) {
        const ids = new Set(cards().map((x) => x.id));
        const related = (card.related || []).map((id) =>
            ids.has(id)
                ? `<a class="rel" data-action="goto-card" data-id="${esc(id)}">${esc(cards().find((x) => x.id === id).name)}</a>`
                : esc(id)
        ).join(", ");
        const references = (card.references || [])
            .map((r) => {
                const title = r.url ? external(r.url, r.title) : esc(r.title);
                return `<li>${title}${r.locator || r.links?.length ? " — " + locatorLinks(r.locator, r.links) : ""}</li>`;
            })
            .join("");

        const speedup = card.speedup || {};
        const regime = card.regime_classification || {};
        const comp = completeness(card);
        const proofFile = regime.proof_file;
        const evidence = card.hardware?.evidence_max;
        const platforms = bestPlatforms(card);

        const complexity = has(card.quantum_complexity) || has(card.classical_baseline)
            ? `<table class="cx"><tr><td>Quantum</td><td>${esc(card.quantum_complexity)}</td></tr><tr><td>Classical</td><td>${esc(card.classical_baseline)}</td></tr></table>`
            : "";

        const header =
            `<h2>${esc(card.name)}</h2>` +
            (card.aliases?.length ? `<div class="hint">${esc(card.aliases.join(" · "))}</div>` : "") +
            `<div class="hd">` +
            `<span class="pill">${esc(card.category)}</span>` +
            (card.subcategory ? `<span class="pill">${esc(card.subcategory)}</span>` : "") +
            (card.year ? `<span class="pill">${esc(card.year)}</span>` : "") +
            `<span class="pill">confidence: ${esc(card.confidence)}</span>` +
            (proofFile ? `<a class="pill pl" href="${esc(proofUrl(proofFile))}" target="_blank" rel="noopener">Proof ↗</a>` : "") +
            `</div>`;

        const completenessBar =
            `<div class="cp" title="${comp.miss.length ? "Missing: " + esc(comp.miss.join(", ")) : "All key fields filled"}">` +
            `<span class="hint">Completeness ${comp.n}/${comp.t}</span>` +
            `<span class="cpb"><i style="width:${100 * comp.n / comp.t}%;background:${completenessColor(comp)}"></i></span>` +
            `</div>` +
            (comp.miss.length ? `<div class="hint cpm">Missing: ${esc(comp.miss.join(", "))}</div>` : "");

        const summary =
            `<div class="sum">` +
            `<div><span class="k">Problem</span>${esc(card.problem) || '<span class="hint">—</span>'}</div>` +
            `<div><span class="k">Speedup</span>` +
                (card.speedup_class && card.speedup_class !== "n/a" ? tag(card.speedup_class, colorFor("speedup_class", card.speedup_class)) : "") +
                provenTag(speedup.proven) +
                (speedup.type ? `<span class="hint">${esc(speedup.type)}</span>` : "") +
            `</div>` +
            `<div><span class="k">Regime</span>` +
                (card.hardware_regime ? tag(card.hardware_regime, colorFor("hardware_regime", card.hardware_regime)) : "") +
                (regime.regime_status ? tag(regime.regime_status, colorFor("regime_classification.regime_status", regime.regime_status)) : "") +
                (evidence ? tag("hardware: " + evidence, colorFor("hardware.evidence_max", evidence)) : "") +
                (platforms?.length ? `<span class="hint">on ${esc(platforms.join(", "))}</span>` : "") +
            `</div>` +
            `</div>`;

        const axesTable =
            `<table class="cx">` +
            `<tr><td>Technique</td><td>${esc(card.technique)}</td></tr>` +
            `<tr><td>Speedup class</td><td>${esc(card.speedup_class)}</td></tr>` +
            `<tr><td>Complexity framework</td><td>${esc(card.complexity_framework)}</td></tr>` +
            `<tr><td>Application domain</td><td>${esc(card.application_domain)}</td></tr>` +
            `<tr><td>Hardware regime</td><td>${esc(card.hardware_regime)}</td></tr>` +
            `<tr><td>Computational model</td><td>${esc(card.computational_model)}</td></tr>` +
            `</table>`;

        const details =
            section("Authors", list(card.authors)) +
            section("Primitives", list(card.primitives)) +
            section("Input model", esc(card.input_model)) +
            section("Hardware era", esc(card.hardware_era)) +
            section("Status", esc(card.status)) +
            section("Evidence basis", esc(card.evidence_basis)) +
            section("Corrections (v4)", list(card.corrections_v4)) +
            section("ID", esc(card.id));

        const folds =
            `<div class="folds">` +
            fold("axes", "Classification (6 axes)", axesTable) +
            fold("regime", "Hardware regime: evidence and justification", regimeHtml(card)) +
            fold("hw", "Hardware platforms", hardwareHtml(card)) +
            fold("oq", `Open questions (${(card.open_questions || []).length})`, list(card.open_questions) || '<span class="hint">None recorded yet.</span>') +
            fold("refs", `References (${(card.references || []).length})`, references ? `<ul>${references}</ul>` : '<span class="hint">None recorded yet.</span>') +
            fold("more", "Details (authors, primitives, input model…)", details) +
            `</div>`;

        return `<div class="card">` +
            header +
            completenessBar +
            summary +
            section("Mechanism", esc(card.mechanism)) +
            section("Complexity", complexity) +
            (speedup.note ? section("Speedup note", esc(speedup.note)) : "") +
            section("Caveats", list(card.caveats)) +
            section("Applications", list(card.applications)) +
            section("Related", related) +
            folds +
            `</div>`;
    }

    function bind() {
        /* Remember which collapsible sections are open, across cards and visits */
        document.addEventListener("toggle", (e) => {
            const details = e.target;
            if (details.tagName === "DETAILS" && details.dataset.k) {
                state.ui.open = { ...state.ui.open, [details.dataset.k]: details.open };
                saveUI();
            }
        }, true);
    }

    QE.cardView = Object.freeze({ tag, provenTag, external, locatorLinks, render, bind });
})();
