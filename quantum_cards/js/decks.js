/*
 * decks.js — deck management: switch, create, rename, delete,
 * and copy / move a card to another deck.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc, clone } = QE.utils;
    const state = QE.state;
    const { createDeck, deck, cards, card, persist, confirmDiscard } = QE.store;
    const { uniqueId } = QE.model;

    function switchDeck(index) {
        if (!confirmDiscard()) {
            QE.app.render();
            return;
        }
        state.editing = false;
        state.data.active = index;
        state.cur = 0;
        $("#q").value = "";
        $("#cat").value = "";
        persist();
        QE.app.render();
    }

    function askDeckName(message, value) {
        const name = prompt(message, value);
        return name && name.trim() ? name.trim() : null;
    }

    function newDeck() {
        if (!QE.mode.requireSandbox("create decks", newDeck)) return;
        const name = askDeckName("Name of the new deck:");
        if (!name) return;
        state.data.decks.push(createDeck(name));
        switchDeck(state.data.decks.length - 1);
    }

    function renameDeck() {
        if (!QE.mode.requireSandbox("rename decks")) return;
        const name = askDeckName("Rename deck:", deck().name);
        if (!name) return;
        deck().name = name;
        persist();
        QE.app.render();
    }

    function deleteDeck() {
        if (!QE.mode.requireSandbox("delete decks")) return;
        if (!confirm(`Delete deck "${deck().name}" and its ${cards().length} card(s)? This cannot be undone.`)) return;
        state.data.decks.splice(state.data.active, 1);
        if (!state.data.decks.length) state.data.decks.push(createDeck("My deck"));
        state.data.active = Math.min(state.data.active, state.data.decks.length - 1);
        state.cur = 0;
        state.editing = false;
        persist();
        QE.app.render();
    }

    function sendCardDialog() {
        if (!QE.mode.requireSandbox("copy or move cards")) return;
        const others = state.data.decks.map((d, i) => [d, i]).filter(([, i]) => i !== state.data.active);
        const options = others.map(([d, i]) => `<option value="${i}">${esc(d.name)}</option>`).join("");

        QE.dialog.open(
            "Copy or move card",
            `<p class="hint">“${esc(card().name)}”</p>
            <label>Target deck<select id="tg">${options}<option value="new">+ New deck…</option></select></label>
            <label class="r"><input type="radio" name="m" value="copy" checked> Copy (keep in this deck)</label>
            <label class="r"><input type="radio" name="m" value="move"> Move (remove from this deck)</label>`,
            "Go",
            () => {
                let target = $("#tg").value;
                const move = $("[name=m]:checked").value === "move";
                if (target === "new") {
                    const name = askDeckName("Name of the new deck:");
                    if (!name) return false;
                    state.data.decks.push(createDeck(name));
                    target = state.data.decks.length - 1;
                } else {
                    target = +target;
                }

                const targetDeck = state.data.decks[target];
                const copy = clone(card());
                copy.id = uniqueId(copy.id, targetDeck);
                targetDeck.algorithms.push(copy);
                if (copy.category && !(copy.category in targetDeck.categories)) {
                    targetDeck.categories[copy.category] = deck().categories[copy.category] || "";
                }
                if (move) QE.editor.removeCurrentCard();

                persist();
                QE.app.render();
            }
        );
    }

    function bind() {
        $("#deck").addEventListener("change", (e) => switchDeck(+e.target.value));
        $("#dnew").addEventListener("click", newDeck);
        $("#dren").addEventListener("click", renameDeck);
        $("#ddel").addEventListener("click", deleteDeck);
        QE.actions.register({ "card-send": sendCardDialog });
    }

    QE.decks = Object.freeze({ switchDeck, sendCardDialog, bind });
})();
