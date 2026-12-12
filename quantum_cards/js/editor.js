/*
 * editor.js — "Edit" tab: edit form, save, add, duplicate and delete cards.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc, clone, get, put } = QE.utils;
    const { FIELDS } = QE.config;
    const state = QE.state;
    const { deck, cards, card, persist, confirmDiscard } = QE.store;
    const { uniqueId } = QE.model;

    /* ---------- Form ---------- */

    function fieldInput(a, [key, label, type]) {
        let value = get(a, key);
        if (type === "list") value = (value || []).join("\n");
        else if (type === "refs") value = (value || []).map((r) => r.title + " | " + r.locator).join("\n");
        else value = value ?? "";

        const name = `name="${key}"`;
        if (type === "area" || type === "list" || type === "refs") {
            return `<label>${label}<textarea ${name} rows="${type === "area" ? 3 : 4}">${esc(value)}</textarea></label>`;
        }
        if (type === "sel") {
            const options = ["high", "medium", "low"].map((o) => `<option ${o === value ? "selected" : ""}>${o}</option>`).join("");
            return `<label>${label}<select ${name}>${options}</select></label>`;
        }
        return `<label>${label}<input ${name} ${type === "cat" ? 'list="cats"' : ""} ${type === "num" ? 'type="number"' : ""} value="${esc(value)}"></label>`;
    }

    function render() {
        return `<div class="bar">` +
            `<strong>Editing: ${esc(card().name)}</strong>` +
            `<span class="sp"></span>` +
            `<button class="pri" data-action="edit-save">Save</button>` +
            `<button data-action="edit-cancel">Cancel</button>` +
            `</div>` +
            `<div class="card" id="form">${FIELDS.map((field) => fieldInput(card(), field)).join("")}</div>`;
    }

    /* Convert a form value back to the card's data type */
    function parseField(key, type, raw) {
        if (type === "list") return raw.split("\n").map((s) => s.trim()).filter(Boolean);
        if (type === "refs") {
            return raw.split("\n").map((s) => s.trim()).filter(Boolean).map((line) => {
                const i = line.lastIndexOf(" | ");
                return i < 0 ? { title: line, locator: "" } : { title: line.slice(0, i), locator: line.slice(i + 3) };
            });
        }
        if (type === "num") return raw === "" ? null : Number(raw);
        if (key === "speedup.proven") return raw.trim() === "true" ? true : raw.trim() === "false" ? false : raw;
        return raw;
    }

    function save() {
        if (!QE.mode.requireSandbox("save cards")) return;
        const edited = clone(card());
        const oldId = edited.id;

        for (const [key, , type] of FIELDS) {
            const value = parseField(key, type, $(`#form [name="${key}"]`).value);
            /* Do not create empty merged-JSON blocks that the card never had */
            if (/^(regime_classification|hardware)\./.test(key) && value === "" && get(edited, key) == null) continue;
            put(edited, key, value);
        }
        if (edited.regime_classification) edited.regime_classification.hardware_regime = edited.hardware_regime;

        if (!edited.id.trim()) return alert("ID is required.");
        if (cards().some((x, i) => i !== state.cur && x.id === edited.id)) {
            return alert("Another card in this deck already uses that ID.");
        }
        /* Keep related links valid when the ID changes */
        if (edited.id !== oldId) {
            cards().forEach((x) => {
                x.related = (x.related || []).map((r) => (r === oldId ? edited.id : r));
            });
        }
        if (edited.category && !(edited.category in deck().categories)) deck().categories[edited.category] = "";

        cards()[state.cur] = edited;
        state.editing = false;
        persist();
        QE.app.render();
    }

    /* ---------- Card actions ---------- */

    /* Remove a card from the current deck and from every related list */
    function removeCurrentCard() {
        const id = card().id;
        cards().splice(state.cur, 1);
        cards().forEach((x) => {
            x.related = (x.related || []).filter((r) => r !== id);
        });
        state.cur = Math.max(0, Math.min(state.cur, cards().length - 1));
    }

    function remove() {
        if (!QE.mode.requireSandbox("delete cards")) return;
        if (!confirm(`Delete "${card().name}"? This cannot be undone (except by re-importing).`)) return;
        removeCurrentCard();
        persist();
        QE.app.render();
    }

    function duplicate() {
        if (state.editing || !QE.mode.requireSandbox("duplicate cards", duplicate)) return;
        const copy = clone(card());
        copy.id = uniqueId(copy.id + "-copy", deck());
        copy.name += " (copy)";
        cards().splice(state.cur + 1, 0, copy);
        state.cur++;
        persist();
        QE.app.render();
    }

    const blankCard = (id, category) => ({
        id,
        name: "New algorithm",
        aliases: [],
        category,
        subcategory: "",
        technique: "",
        speedup_class: "",
        complexity_framework: "",
        application_domain: "",
        hardware_regime: "",
        computational_model: "",
        year: null,
        authors: [],
        problem: "",
        mechanism: "",
        primitives: [],
        input_model: "",
        quantum_complexity: "",
        classical_baseline: "",
        speedup: { type: "", proven: false, note: "" },
        hardware_era: "",
        status: "",
        caveats: [],
        open_questions: [],
        applications: [],
        related: [],
        references: [],
        evidence_basis: "",
        confidence: "low"
    });

    function add() {
        if (!confirmDiscard() || !QE.mode.requireSandbox("add cards", add)) return;
        state.graph.on = false;
        /* Pre-fill the category when the header filters on one */
        const category = ($("#ax").value || "category") === "category" ? $("#cat").value : "";
        cards().push(blankCard(uniqueId("new-card", deck()), category));
        $("#q").value = "";
        state.cur = cards().length - 1;
        state.editing = true;
        QE.app.render();
    }

    function edit() {
        if (!QE.mode.requireSandbox("edit cards", edit)) return;
        state.editing = true;
        QE.app.render();
    }

    /* ---------- Wiring ---------- */

    function bind() {
        $("#add").addEventListener("click", add);
        QE.actions.register({
            "edit-save": save,
            "edit-cancel": () => QE.browse.go(state.cur),
            "card-edit": edit,
            "card-duplicate": duplicate,
            "card-delete": remove
        });
    }

    QE.editor = Object.freeze({ render, save, add, edit, duplicate, remove, removeCurrentCard, bind });
})();
