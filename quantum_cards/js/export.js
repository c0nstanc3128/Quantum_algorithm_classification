/*
 * export.js — export cards (current card, filtered, deck, all decks)
 * as JSON, JSON Lines, CSV, Markdown or standalone HTML.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc, get, slug, download } = QE.utils;
    const { FIELDS, EXPORT_FORMATS } = QE.config;
    const state = QE.state;
    const { deck, cards, card } = QE.store;

    /* Stylesheet embedded in the exported HTML file */
    const EXPORT_HTML_STYLE =
        "body{font:15px/1.5 system-ui,sans-serif;max-width:820px;margin:2em auto;padding:0 1em;color:#1d1d1b}" +
        "article{border:1px solid #ddd;border-radius:10px;padding:8px 20px;margin:1.2em 0;break-inside:avoid}" +
        "h2{margin-bottom:.3em}p{margin:.3em 0}ul{margin:.2em 0}" +
        "@media print{article{border-color:#999}}";

    /* Field label without the "Axis · " prefix and "(…)" hint */
    const shortLabel = (label) => label.replace(/^Axis · /, "").replace(/ \(.*\)$/, "");

    function fieldValue(a, [key, , type]) {
        const value = get(a, key);
        if (type === "list") return value || [];
        if (type === "refs") return (value || []).map((r) => (r.locator ? r.title + " | " + r.locator : r.title));
        return value == null ? "" : String(value);
    }

    /* [{ deck, cards }] for the chosen scope */
    function groups(scope) {
        if (scope === "card") return [{ deck: deck(), cards: [card()] }];
        if (scope === "filtered") return [{ deck: deck(), cards: QE.filters.visibleIndices().map((i) => cards()[i]) }];
        if (scope === "deck") return [{ deck: deck(), cards: cards() }];
        return state.data.decks.map((d) => ({ deck: d, cards: d.algorithms }));
    }

    const deckObject = (group) => ({
        name: group.deck.name,
        metadata: { ...group.deck.metadata, count: group.cards.length, edited: new Date().toISOString() },
        categories: group.deck.categories,
        algorithms: group.cards
    });

    /* ---------- Formats ---------- */

    function toCsv(groupList) {
        const quote = (s) => {
            s = String(s);
            return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const rows = [["deck", ...FIELDS.map((f) => f[0])]];
        groupList.forEach((g) => g.cards.forEach((c) => rows.push([
            g.deck.name,
            ...FIELDS.map((f) => {
                const value = fieldValue(c, f);
                return Array.isArray(value) ? value.join("; ") : value;
            })
        ])));
        /* BOM so that spreadsheet software detects UTF-8 */
        return "﻿" + rows.map((r) => r.map(quote).join(",")).join("\r\n");
    }

    function toMarkdown(groupList, all) {
        const cardMd = (c) =>
            `${all ? "##" : "#"} ${c.name}\n\n` +
            FIELDS.filter((f) => f[0] !== "name").map((f) => {
                const value = fieldValue(c, f);
                if (Array.isArray(value)) return value.length ? `**${shortLabel(f[1])}:**\n${value.map((x) => "- " + x).join("\n")}\n` : "";
                return value === "" ? "" : `**${shortLabel(f[1])}:** ${value}\n`;
            }).filter(Boolean).join("\n");

        return groupList.map((g) =>
            (all ? `# ${g.deck.name}\n\n` : "") + g.cards.map(cardMd).join("\n---\n\n")
        ).join("\n\n");
    }

    function toHtml(groupList, all) {
        const cardHtml = (c) =>
            `<article><h2>${esc(c.name)}</h2>` +
            FIELDS.filter((f) => f[0] !== "name").map((f) => {
                const value = fieldValue(c, f);
                if (Array.isArray(value)) {
                    return value.length ? `<p><b>${esc(shortLabel(f[1]))}</b></p><ul>${value.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
                }
                return value === "" ? "" : `<p><b>${esc(shortLabel(f[1]))}:</b> ${esc(value)}</p>`;
            }).join("") +
            `</article>`;

        const body = groupList.map((g) => (all ? `<h1>${esc(g.deck.name)}</h1>` : "") + g.cards.map(cardHtml).join("")).join("");
        return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Quantum Algorithm Cards</title>` +
            `<style>${EXPORT_HTML_STYLE}</style></head><body>${body}</body></html>`;
    }

    function build(format, groupList, all) {
        switch (format) {
            case "json":
                return JSON.stringify(
                    all ? { format: "quantum-cards-bundle", decks: groupList.map(deckObject) } : deckObject(groupList[0]),
                    null,
                    2
                );
            case "jsonl":
                return groupList.flatMap((g) => g.cards.map((c) => JSON.stringify({ deck: g.deck.name, ...c }))).join("\n");
            case "csv":
                return toCsv(groupList);
            case "md":
                return toMarkdown(groupList, all);
            default:
                return toHtml(groupList, all);
        }
    }

    /* ---------- Dialog ---------- */

    function openDialog() {
        const hasCard = cards().length > 0 && !state.editing;
        const formatOptions = Object.entries(EXPORT_FORMATS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");

        QE.dialog.open(
            "Export cards",
            `<label>What to export<select id="sc">
                ${hasCard ? `<option value="card">Current card</option>` : ""}
                <option value="filtered">Cards shown by the current filter / search</option>
                <option value="deck" selected>Whole deck “${esc(deck().name)}” (${cards().length})</option>
                <option value="all">All decks (${state.data.decks.length})</option>
            </select></label>
            <label>Format<select id="fm">${formatOptions}</select></label>
            <p class="hint">All decks as JSON produces one bundle file that re-imports as separate decks. CSV, Markdown and HTML include the deck name.</p>`,
            "Download",
            () => {
                const scope = $("#sc").value;
                const format = $("#fm").value;
                const groupList = groups(scope);
                if (!groupList.some((g) => g.cards.length)) {
                    alert("Nothing to export.");
                    return false;
                }
                const all = scope === "all";
                const suffix = scope === "card" ? "-" + slug(card().id) : scope === "filtered" ? "-filtered" : "";
                const filename = (all ? "quantum-cards-all-decks" : slug(deck().name) + suffix) + "." + EXPORT_FORMATS[format][1];
                download(build(format, groupList, all), filename, EXPORT_FORMATS[format][2]);
            }
        );
    }

    function bind() {
        $("#exp").addEventListener("click", openDialog);
    }

    QE.exporter = Object.freeze({ build, openDialog, bind });
})();
