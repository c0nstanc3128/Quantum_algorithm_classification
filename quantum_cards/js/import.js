/*
 * import.js — import one or more JSON files (button or drag & drop).
 * Accepts: an array of cards, a deck { algorithms }, or a bundle { decks }.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc, clone, readText } = QE.utils;
    const state = QE.state;
    const { createDeck, deck, persist } = QE.store;
    const { uniqueId } = QE.model;

    /* Turn any supported JSON shape into a list of decks; throws if unsupported. */
    function normalize(json, filename) {
        const base = filename.replace(/\.json$/i, "");
        if (Array.isArray(json)) {
            return [{ name: base, metadata: {}, categories: {}, algorithms: json }];
        }
        if (Array.isArray(json?.decks)) {
            return json.decks.filter((d) => Array.isArray(d.algorithms)).map((d, i) => ({
                name: d.name || d.metadata?.title || base + " " + (i + 1),
                metadata: d.metadata || {},
                categories: d.categories || {},
                algorithms: d.algorithms
            }));
        }
        if (Array.isArray(json?.algorithms)) {
            return [{
                name: json.name || json.metadata?.title || base,
                metadata: json.metadata || {},
                categories: json.categories || {},
                algorithms: json.algorithms
            }];
        }
        throw new Error("Unsupported card JSON: " + filename);
    }

    function addAsNewDecks(found) {
        const first = state.data.decks.length;
        found.forEach((d) => state.data.decks.push(createDeck(d.name, {
            metadata: d.metadata,
            categories: d.categories,
            algorithms: clone(d.algorithms)
        })));
        state.data.active = first;
    }

    /* policy: "rename" (keep both) | "skip" | "over" (overwrite) */
    function mergeIntoCurrentDeck(found, policy) {
        const target = deck();
        for (const d of found) {
            Object.entries(d.categories).forEach(([key, value]) => {
                if (!(key in target.categories)) target.categories[key] = value;
            });
            for (const incoming of clone(d.algorithms)) {
                const index = target.algorithms.findIndex((x) => x.id === incoming.id);
                if (index < 0) {
                    target.algorithms.push(incoming);
                } else if (policy === "over") {
                    target.algorithms[index] = incoming;
                } else if (policy === "rename") {
                    incoming.id = uniqueId(incoming.id, target);
                    target.algorithms.push(incoming);
                }
            }
        }
    }

    async function readFiles(fileList) {
        const files = [...fileList].filter((f) => /\.json$/i.test(f.name) || f.type === "application/json");
        if (!files.length) return;

        const found = [];
        const failed = [];
        for (const file of files) {
            try {
                found.push(...normalize(JSON.parse(await readText(file)), file.name));
            } catch (error) {
                failed.push(file.name);
            }
        }
        if (failed.length) alert("Could not read as card JSON:\n" + failed.join("\n"));
        if (!found.length) return;

        const plural = found.length > 1 ? "s" : "";
        QE.dialog.open(
            `Import ${found.length} deck${plural}`,
            `<ul>${found.map((d) => `<li><b>${esc(d.name)}</b> — ${d.algorithms.length} cards</li>`).join("")}</ul>
            <label class="r"><input type="radio" name="im" value="new" checked> Create a new deck for each</label>
            <label class="r"><input type="radio" name="im" value="merge"> Merge everything into the current deck “${esc(deck().name)}”</label>
            <label id="dupl" hidden>If a card ID already exists<select id="dup">
                <option value="rename">Keep both (rename the imported one)</option>
                <option value="skip">Skip the imported one</option>
                <option value="over">Overwrite the existing one</option>
            </select></label>`,
            "Import",
            () => {
                if ($("[name=im]:checked").value === "new") addAsNewDecks(found);
                else mergeIntoCurrentDeck(found, $("#dup").value);

                state.cur = 0;
                state.editing = false;
                $("#q").value = "";
                $("#cat").value = "";
                state.graph.on = true;
                state.graph.positions = {};
                state.graph.nodes = [];
                persist();
                QE.app.render();
                setTimeout(QE.graphLayout.fitView, 1200);
            }
        );

        /* The duplicate-ID policy only matters when merging */
        $$("[name=im]").forEach((radio) => {
            radio.addEventListener("change", () => {
                $("#dupl").hidden = $("[name=im]:checked").value !== "merge";
            });
        });
    }

    function bind() {
        const input = $("#file");
        const pick = () => {
            if (QE.mode.requireSandbox("import files", pick)) input.click();
        };
        $("#imp").addEventListener("click", pick);
        input.addEventListener("change", (e) => {
            readFiles(e.target.files);
            e.target.value = "";
        });

        /* Drop JSON files anywhere on the page */
        window.addEventListener("dragover", (e) => {
            e.preventDefault();
            document.body.classList.add("dz");
        });
        window.addEventListener("dragleave", (e) => {
            if (!e.relatedTarget) document.body.classList.remove("dz");
        });
        window.addEventListener("drop", (e) => {
            e.preventDefault();
            document.body.classList.remove("dz");
            const files = [...e.dataTransfer.files];
            if (!files.length) return;
            if (QE.mode.requireSandbox("import files", () => readFiles(files))) readFiles(files);
        });
    }

    QE.importer = Object.freeze({ normalize, readFiles, bind });
})();
