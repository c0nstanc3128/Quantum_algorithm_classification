(() => {
    const KEY = "quantum-cards-v3";
    const OLD_KEY = "quantum-cards-v2";
    const SANDBOX_KEY = "quantum-cards-sandbox-v1";
    const MODE_KEY = "quantum-cards-mode";
    const LINKS = window.QuantumLinks;
    const AXES = [
        ["category", "Category"],
        ["technique", "Technique"],
        ["speedup_class", "Speedup class"],
        ["complexity_framework", "Complexity framework"],
        ["application_domain", "Application domain"],
        ["hardware_regime", "Hardware regime"],
        ["computational_model", "Computational model"],
        ["material_domain", "Materials & technology"]
    ];
    const FIELDS = [
        ["id", "ID", "text"],
        ["name", "Name", "text"],
        ["aliases", "Aliases (one per line)", "list"],
        ["category", "Category", "text"],
        ["subcategory", "Subcategory", "text"],
        ["technique", "Technique", "text"],
        ["speedup_class", "Speedup class", "text"],
        ["complexity_framework", "Complexity framework", "text"],
        ["application_domain", "Application domain", "text"],
        ["hardware_regime", "Hardware regime", "text"],
        ["material_domain", "Materials & technology", "text"],
        ["computational_model", "Computational model", "text"],
        ["year", "Year", "number"],
        ["authors", "Authors (one per line)", "list"],
        ["problem", "Problem / description", "area"],
        ["mechanism", "Mechanism", "area"],
        ["primitives", "Primitives (one per line)", "list"],
        ["input_model", "Input model", "text"],
        ["quantum_complexity", "Quantum complexity", "text"],
        ["classical_baseline", "Classical baseline", "text"],
        ["speedup.type", "Speedup type", "text"],
        ["speedup.proven", "Speedup evidence (true / false / conditional)", "text"],
        ["speedup.note", "Speedup note", "area"],
        ["hardware_era", "Hardware era", "text"],
        ["status", "Status", "text"],
        ["caveats", "Caveats (one per line)", "list"],
        ["open_questions", "Open questions (one per line)", "list"],
        ["applications", "Applications (one per line)", "list"],
        ["related", "Related card IDs (one per line)", "list"],
        ["references", "References (one per line: title | locator)", "refs"],
        ["evidence_basis", "Evidence basis", "text"],
        ["confidence", "Confidence", "select"]
    ];

    const CONFIDENCE = { 
        high: 3, medium: 2, low: 1 
    };
    const $ = (selector, root = document) => root.querySelector(selector);
    const esc = (value) =>
        String(value ?? "").replace(/[&<>"]/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;"
        })[char]);
    const clone = (value) => JSON.parse(JSON.stringify(value));
    const get = (object, path) => 
        path.split(".").reduce((value, key) => 
            value?.[key], object);
    const put = (object, path, value) => {
        const parts = path.split(".");
        const last = parts.pop();
        let current = object;
        parts.forEach((part) => {
            current[part] ??= {};
            current = current[part];
        });
        current[last] = value;
    };
    const uid = () => 
        `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const splitLines = (value) => 
        String(value ?? "").split(/\r?\n/).map(
            (part) => part.trim()
        ).filter(Boolean);

    function normalizeList(value) {
        if (Array.isArray(value)) 
            return value;
        if (typeof value === "string") 
            return splitLines(value);
        return [];
    }

    function normalizeReferences(value) {
        if (!Array.isArray(value)) {
            return splitLines(value).map((line) => {
                const divider = line.lastIndexOf(" | ");
                return divider < 0
                    ? { title: line, locator: "" }
                    : { title: line.slice(0, divider), locator: line.slice(divider + 3) };
            });
        }
        return value.map((reference) => {
            if (typeof reference === "string") {
                const divider = reference.lastIndexOf(" | ");
                return divider < 0
                    ? { title: reference, locator: "" }
                    : { title: reference.slice(0, divider), locator: reference.slice(divider + 3) };
            }
            const normalized = {
                title: String(reference?.title ?? ""),
                locator: String(reference?.locator ?? reference?.url ?? "")
            };
            if (Array.isArray(reference?.links) && reference.links.length) {
                normalized.links = reference.links
                    .filter((link) => /^https?:\/\//i.test(String(link?.url ?? "")))
                    .map((link) => ({ label: String(link.label ?? link.url), url: String(link.url) }));
            }
            return normalized;
        });
    }

    // Clickable links of a reference: the verified `links` from the JSON when present,
    // otherwise links derived from the locator (arXiv id, DOI, IACR ePrint, plain URL).
    function referenceLinks(reference) {
        if (reference.links?.length) return reference.links;
        const locator = reference.locator || "";
        const links = [];
        const urls = locator.match(/https?:\/\/\S+/g) || [];
        urls.forEach((url) => links.push({ label: new URL(url).hostname.replace(/^www\./, ""), url }));
        const rest = locator.replace(/https?:\/\/\S+/g, "");
        const doiPattern = /(?:doi:|DOI )\s*(10\.\d{4,9}\/[^\s;,)]+)/gi;
        const withoutDois = rest.replace(doiPattern, "");
        for (const match of withoutDois.matchAll(/arXiv:\s*((?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7})|\d{4}\.\d{4,5})(?:v\d+)?\b|\b((?:quant-ph|math|cs|cond-mat|hep-th|physics)\/\d{7})\b/g)) {
            const id = match[1] || match[2];
            links.push({ label: `arXiv:${id}`, url: `https://arxiv.org/abs/${id}` });
        }
        for (const match of rest.matchAll(doiPattern)) {
            const doi = match[1].replace(/\.$/, "");
            links.push({ label: `DOI:${doi}`, url: `https://doi.org/${doi}` });
        }
        for (const match of rest.matchAll(/ePrint\s*:?\s*(\d{4}\/\d{3,5})/g)) {
            links.push({ label: `ePrint ${match[1]}`, url: `https://eprint.iacr.org/${match[1]}` });
        }
        return links.filter((link, index) => links.findIndex((other) => other.url === link.url) === index);
    }

    function normalizeCard(raw = {}, index = 0) {
        const card = { ...raw };

        const keyMap = {
            "speedup-class": "speedup_class",
            "complexity-framework": "complexity_framework",
            "application-domain": "application_domain",
            "hardware-regime": "hardware_regime",
            "computational-model": "computational_model",
            "material-domain": "material_domain",
            description: "problem"
        };

        Object.entries(keyMap).forEach(([source, destination]) => {
            if (card[destination] == null && card[source] != null) 
                card[destination] = card[source];
        });
        const speedup = card.speedup && typeof card.speedup === "object" ? { ...card.speedup } : {};
        let proven = speedup.proven ?? card["speedup-proven"] ?? card.speedup_proven;
        
        if (proven === "proven" || proven === "true") 
            proven = true;
        else if (proven === "not-proven" || proven === "false") 
            proven = false;
        else if (proven === "conditional") 
            proven = "conditional";

        speedup.proven = proven ?? false;
        speedup.type ??= card.speedup_type ?? "";
        speedup.note ??= card.speedup_note ?? "";
        card.speedup = speedup;
        card.id = String(card.id ?? `card-${index + 1}`);
        card.name = String(card.name ?? "Untitled algorithm");
        card.year = card.year === "" || card.year == null ? null : Number(card.year);
        card.aliases = normalizeList(card.aliases);
        card.authors = normalizeList(card.authors);
        card.primitives = normalizeList(card.primitives);
        card.caveats = normalizeList(card.caveats);
        card.open_questions = normalizeList(card.open_questions);
        card.applications = normalizeList(card.applications);
        card.related = normalizeList(card.related ?? card["related-links"]);
        card.references = normalizeReferences(card.references);
        
        return card;
    }

    function emptyDeck(name) {
        return { 
            id: uid(), 
            name, 
            metadata: {}, 
            categories: {}, 
            algorithms: [] 
        };
    }

    function normalizeDeck(deck, fallbackName) {
        return {
            id: String(deck.id ?? uid()),
            name: String(deck.name ?? deck.metadata?.title ?? fallbackName),
            metadata: deck.metadata && typeof deck.metadata === "object" ? deck.metadata : {},
            categories: deck.categories && typeof deck.categories === "object" ? deck.categories : {},
            algorithms: Array.isArray(deck.algorithms)
                ? deck.algorithms.map(normalizeCard)
                : []
        };
    }

    function loadState() {
        try {
            const stored = localStorage.getItem(KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed.decks) && parsed.decks.length) {
                    parsed.decks = parsed.decks.map((deck, index) => normalizeDeck(deck, `Deck ${index + 1}`));
                    parsed.active = Math.max(0, Math.min(Number(parsed.active) || 0, parsed.decks.length - 1));
                    return parsed;
                }
            }

            const old = localStorage.getItem(OLD_KEY);

            if (old) {
                const previous = JSON.parse(old);
                return {
                    decks: [normalizeDeck({
                        name: previous.metadata?.title || "Main deck",
                        metadata: previous.metadata,
                        categories: previous.categories,
                        algorithms: previous.algorithms
                    }, "Main deck")],
                    active: 0
                };
            }
        } catch (error) {
            console.error("Could not load the saved card collection.", error);
            alert("The saved collection could not be read. Import a JSON backup to restore it.");
        }

        return { decks: [emptyDeck("My deck")], active: 0 };
    }

    function loadSandboxState(officialState) {
        let stored;
        try {
            stored = localStorage.getItem(SANDBOX_KEY);
        } catch (error) {
            console.error("Could not load the sandbox collection.", error);
            alert("The sandbox collection could not be read. Export or remove its saved browser data to recover.");
            return clone(officialState);
        }
        if (!stored) {
            const initialCopy = clone(officialState);
            try {
                localStorage.setItem(SANDBOX_KEY, JSON.stringify(initialCopy));
            } catch (error) {
                console.error("Could not initialize the sandbox copy.", error);
                alert("The editable sandbox copy could not be saved in this browser.");
            }
            return initialCopy;
        }
        try {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed.decks) && parsed.decks.length) {
                parsed.decks = parsed.decks.map((item, index) =>
                    normalizeDeck(item, `Sandbox deck ${index + 1}`)
                );
                parsed.active = Math.max(0, Math.min(Number(parsed.active) || 0, parsed.decks.length - 1));
                const onlyPlaceholder = parsed.decks.length === 1
                    && parsed.decks[0].name === "Verified collection"
                    && parsed.decks[0].algorithms.length === 0;
                if (onlyPlaceholder) {
                    const initialCopy = clone(officialState);
                    localStorage.setItem(SANDBOX_KEY, JSON.stringify(initialCopy));
                    return initialCopy;
                }
                return parsed;
            }
        } catch (error) {
            console.error("Could not load the sandbox collection.", error);
            alert("The sandbox collection could not be read. Export or remove its saved browser data to recover.");
        }
        return { decks: [emptyDeck("My sandbox")], active: 0 };
    }

    function loadModePreference() {
        try {
            return localStorage.getItem(MODE_KEY) === "sandbox" ? "sandbox" : "verified";
        } catch (error) {
            console.error("Could not read the selected data mode.", error);
            return "verified";
        }
    }

    async function loadOfficialState() {
        const response = await fetch(LINKS.officialData);
        if (!response.ok) {
            throw new Error(`Could not load the official collection (HTTP ${response.status}).`);
        }
        const parsed = await response.json();
        if (!parsed || typeof parsed !== "object") {
            throw new Error("The official collection is not valid JSON.");
        }
        return {
            decks: [normalizeDeck({
                name: parsed.metadata?.title || "Verified collection",
                metadata: parsed.metadata,
                categories: parsed.categories,
                algorithms: parsed.algorithms
            }, "Verified collection")],
            active: 0
        };
    }

    const officialData = { decks: [emptyDeck("Verified collection")], active: 0 };
    const sandboxData = clone(officialData);
    const initialMode = loadModePreference();
    const state = {
        mode: initialMode,
        officialData,
        sandboxData,
        data: initialMode === "sandbox" ? sandboxData : officialData,
        currentId: null,
        editingId: null,
        draftFilters: freshFilters(),
        activeFilters: freshFilters(),
        graphTagMode: "any",
        graphApi: null,
        routeSkipReset: false,
        sort: "name",
        sortDirection: 1,
        view: "grid",
        showLimit: 300,
        browseFiltersOpen: false
    };

    function freshFilters() {
        return {
            q: "",
            axis: "",
            value: "",
            yearFrom: "",
            yearTo: "",
            confidence: new Set(),
            proven: "",
            material: "",
            related: "",
            references: "",
            status: "",
            tags: new Set(),
            mode: "facets"
        };
    }

    const deck = () => state.data.decks[state.data.active];
    const cards = () => deck()?.algorithms ?? [];
    const currentCard = () => cards().find((card) => card.id === state.currentId);

    function requireSandbox(action) {
        if (state.mode === "sandbox") return true;
        alert(`Official data is read-only. Switch to Sandbox to ${action}.`);
        return false;
    }

    function persist() {
        if (state.mode !== "sandbox") {
            console.error("Refusing to save changes outside Sandbox mode.");
            return false;
        }
        try {
            localStorage.setItem(SANDBOX_KEY, JSON.stringify(state.data));
            return true;
        } catch (error) {
            console.error("Could not save the sandbox collection.", error);
            alert("Browser storage is full or unavailable. Export the sandbox to keep a backup.");
            return false;
        }
    }

    function cardTags(card) {
        return new Set(AXES.map(([key]) => card[key] ? `${key}::${card[key]}` : null).filter(Boolean));
    }

    function queryTerms(query) {
        return [...String(query ?? "").toLowerCase().matchAll(/"([^"]+)"|(-?[\w]+(?:-[\w]+)*)/g)]
            .map((match) => (match[1] || match[2]).trim())
            .filter(Boolean);
    }

    function materialMatches(card, selected) {
        if (!selected) return true;
        const text = `${card.material_domain ?? ""} ${card.hardware_regime ?? ""}`.toLowerCase();
        const aliases = {
            supra: ["superconduct", "supraconduct"],
            "trap-ion": ["trapped ion", "ion trap"],
            "neutral-atom": ["neutral atom"],
            photo: ["photonic", "photon"],
            spins: ["spin"],
            topo: ["topological"]
        };
        const terms = aliases[selected] || [selected.toLowerCase()];
        return terms.some((term) => text.includes(term));
    }

    function pass(card, filters, tags = filters.tags) {
        const year = Number(card.year);
        if (filters.yearFrom !== "" && (!Number.isFinite(year) || year < Number(filters.yearFrom))) return false;
        if (filters.yearTo !== "" && (!Number.isFinite(year) || year > Number(filters.yearTo))) return false;
        if (filters.confidence.size && !filters.confidence.has(card.confidence)) return false;
        const proven = card.speedup?.proven;
        if (filters.proven === "proven" && proven !== true) return false;
        if (filters.proven === "not-proven" && proven !== false) return false;
        if (filters.proven === "conditional" && (proven === true || proven === false)) return false;
        if (!materialMatches(card, filters.material)) return false;
        const hasRelated = card.related?.length > 0;
        const hasReferences = card.references?.length > 0;
        if (filters.related === "has-links" && !hasRelated) return false;
        if (filters.related === "no-links" && hasRelated) return false;
        if (filters.references === "has-references" && !hasReferences) return false;
        if (filters.references === "no-references" && hasReferences) return false;
        if (filters.status && !String(card.status ?? "").toLowerCase().includes(filters.status.toLowerCase())) return false;
        if (filters.value) {
            const value = filters.value.toLowerCase();
            const axes = filters.axis
                ? [filters.axis.replaceAll("-", "_")]
                : AXES.map(([key]) => key);
            if (!axes.some((axis) => String(card[axis] ?? "").toLowerCase().includes(value))) return false;
        }
        if (tags.size) {
            const values = cardTags(card);
            let matched;
            if (filters.mode === "facets") {
                const byAxis = new Map();
                tags.forEach((tag) => {
                    const axis = tag.slice(0, tag.indexOf("::"));
                    if (!byAxis.has(axis)) byAxis.set(axis, []);
                    byAxis.get(axis).push(tag);
                });
                matched = [...byAxis.values()].every((group) =>
                    group.some((tag) => values.has(tag))
                );
            } else {
                matched = filters.mode === "all"
                    ? [...tags].every((tag) => values.has(tag))
                    : [...tags].some((tag) => values.has(tag));
            }
            if (!matched) return false;
        }
        const text = JSON.stringify(card).toLowerCase();
        for (const term of queryTerms(filters.q)) {
            if (term.startsWith("-")) {
                if (term.length > 1 && text.includes(term.slice(1))) return false;
            } else if (!text.includes(term)) {
                return false;
            }
        }
        return true;
    }

    function visibleCards() {
        return cards().filter((card) => pass(card, state.activeFilters));
    }

    function allDeckGroups() {
        const sorted = [deck(), ...state.data.decks.filter((item) => item !== deck())];
        return sorted.map((item) => ({
            id: item.id,
            name: item.name,
            cards: item.algorithms
        }));
    }

    function setupThemeToggle() {
        const switcher = document.querySelector(".qc-mode-switch");
        const button = document.createElement("button");
        button.id = "qc-theme-toggle";
        button.type = "button";
        button.className = "qc-theme-toggle";
        switcher.append(button);
        let theme;
        try {
            theme = localStorage.getItem("qc-theme");
        } catch (error) {
            console.error("Could not read the theme preference.", error);
        }
        if (theme !== "light" && theme !== "dark") {
            theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
        const apply = () => {
            document.documentElement.setAttribute("data-theme", theme);
            button.textContent = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
            button.setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} mode`);
            button.setAttribute("aria-pressed", String(theme === "dark"));
        };
        button.addEventListener("click", () => {
            theme = theme === "dark" ? "light" : "dark";
            try {
                localStorage.setItem("qc-theme", theme);
            } catch (error) {
                console.error("Could not save the theme preference.", error);
            }
            apply();
        });
        apply();
    }

    function setupModeSwitch() {
        const switcher = document.querySelector(".qc-mode-switch");
        const modeSelect = $("#qc-data-mode");
        if (!switcher || !modeSelect) {
            throw new Error("The data mode controls are missing from index.html.");
        }
        modeSelect.value = state.mode;
        modeSelect.addEventListener("change", (event) => setMode(event.target.value));
        updateModeUi();
    }

    function setupLinkDisplays() {
        [
            ["#qc-official-link", "#qc-official-link-row", LINKS.officialData],
            ["#qc-shared-link", "#qc-shared-link-row", LINKS.submissionIssueUrl]
        ].forEach(([linkSelector, rowSelector, url]) => {
            const link = $(linkSelector);
            const row = $(rowSelector);
            if (!link || !row) {
                throw new Error("A configured link display is missing from index.html.");
            }
            link.href = url;
            link.textContent = url;
            row.hidden = false;
        });
    }

    function updateModeUi() {
        const sandbox = state.mode === "sandbox";
        const modeSelect = $("#qc-data-mode");
        if (modeSelect) modeSelect.value = state.mode;
        $("#qc-mode-status").textContent = sandbox
            ? "An editable copy of the official collection. Sandbox changes are saved in this browser only; import, edit, create, and export here."
            : "Verified collection from the repository. Export is available; editing and importing require Sandbox mode.";
        $("#import-file").disabled = !sandbox;
        $("#add-card-button").disabled = !sandbox;
        const importLabel = document.querySelector('label[for="import-file"]');
        importLabel.textContent = sandbox ? "Import a JSON file" : "Import JSON (Sandbox only)";
        const addLink = document.querySelector('#site-navigation a[href="#add"]');
        addLink.textContent = sandbox ? "Add card" : "Add card (Sandbox only)";
        $("#qc-export-button").disabled = false;
    }

    function setMode(mode) {
        if (mode !== "verified" && mode !== "sandbox") {
            console.error(`Unknown data mode: ${mode}`);
            return;
        }
        if (mode === state.mode) return;
        state.mode = mode;
        state.data = mode === "sandbox" ? state.sandboxData : state.officialData;
        state.currentId = cards()[0]?.id ?? null;
        state.editingId = null;
        state.draftFilters = freshFilters();
        state.activeFilters = freshFilters();
        state.showLimit = 300;
        writeFiltersToInputs(state.draftFilters);
        try {
            localStorage.setItem(MODE_KEY, mode);
        } catch (error) {
            console.error("Could not save the selected data mode.", error);
        }
        updateModeUi();
        renderFilterPanel();
        route();
    }

    function setupFilterPanel() {
        const filterPage = $("#filters");
        const filterForm = filterPage.querySelector("form");
        const activeSection = filterPage.querySelector('[aria-labelledby="active-filters-heading"]');
        if (!$("#match-mode option[value='facets']")) {
            $("#match-mode").insertAdjacentHTML(
                "beforeend",
                '<option value="facets">All groups (OR within each group)</option>'
            );
        }
        writeFiltersToInputs(state.draftFilters);
        activeSection.insertAdjacentHTML("beforebegin", `
            <section aria-label="Classification value filters">
                <h3>Classification values</h3>
                <div id="qc-filter-tags" class="qc-filter-tags"></div>
            </section>
            <div class="qc-actions">
                <button id="qc-apply-browse" type="button">Apply filters &amp; browse</button>
                <button id="qc-apply-graph" type="button">Apply filters &amp; open graph</button>
            </div>
        `);
        $("#qc-apply-browse").addEventListener("click", () => applyFilters("results"));
        $("#qc-apply-graph").addEventListener("click", () => applyFilters("graph"));
        filterForm.addEventListener("submit", (event) => {
            event.preventDefault();
            readDraftFromInputs();
            applyFilters("results");
        });
        filterForm.addEventListener("reset", () => {
            window.setTimeout(() => {
                $("#q").value = "";
                state.draftFilters = freshFilters();
                state.activeFilters = freshFilters();
                readDraftFromInputs();
                renderFilterPanel();
                renderAll();
            });
        });
        filterForm.addEventListener("input", updateDraft);
        filterForm.addEventListener("change", updateDraft);
        $("#qc-filter-tags").addEventListener("click", (event) => {
            const button = event.target.closest("[data-tag]");
            if (!button) return;
            const tag = button.dataset.tag;
            state.draftFilters.tags.has(tag)
                ? state.draftFilters.tags.delete(tag)
                : state.draftFilters.tags.add(tag);
            renderFilterPanel();
        });
        $("#q").addEventListener("input", updateDraft);
        $("header form[role=search]").addEventListener("submit", (event) => {
            event.preventDefault();
            readDraftFromInputs();
            applyFilters("results");
        });
    }

    function readDraftFromInputs() {
        const filters = state.draftFilters;
        filters.q = $("#q").value;
        filters.mode = $("#match-mode").value;
        filters.axis = $("#axis").value;
        filters.value = $("#classification-value").value;
        filters.yearFrom = $("#year-from").value;
        filters.yearTo = $("#year-to").value;
        filters.confidence = new Set(
            [...document.querySelectorAll('#filters input[name="confidence"]:checked')]
                .map((input) => input.value)
        );
        filters.proven = $("#speedup-proven").value;
        filters.material = $("#material-domain").value;
        filters.related = $("#related-links").value;
        filters.references = $("#references").value;
        filters.status = $("#status").value;
    }

    function updateDraft() {
        readDraftFromInputs();
        renderFilterPanel();
    }

    function writeFiltersToInputs(filters) {
        $("#q").value = filters.q;
        $("#match-mode").value = filters.mode;
        $("#axis").value = filters.axis;
        $("#classification-value").value = filters.value;
        $("#year-from").value = filters.yearFrom;
        $("#year-to").value = filters.yearTo;
        document.querySelectorAll('#filters input[name="confidence"]').forEach((input) => {
            input.checked = filters.confidence.has(input.value);
        });
        $("#speedup-proven").value = filters.proven;
        $("#material-domain").value = filters.material;
        $("#related-links").value = filters.related;
        $("#references").value = filters.references;
        $("#status").value = filters.status;
    }

    function preserveScroll(render) {
        const x = window.scrollX;
        const y = window.scrollY;
        const elements = [...document.querySelectorAll("main, main > section, main > aside, #qc-results, #qc-graph")];
        const positions = elements.map((element) => [element, element.scrollLeft, element.scrollTop]);
        render();
        window.scrollTo(x, y);
        requestAnimationFrame(() => {
            window.scrollTo(x, y);
            positions.forEach(([element, left, top]) => {
                if (element.isConnected) {
                    element.scrollLeft = left;
                    element.scrollTop = top;
                }
            });
        });
    }

    function renderFilterPanel() {
        preserveScroll(renderFilterPanelContent);
    }

    function renderFilterPanelContent() {
        const cardsInDeck = cards();
        const chipHost = $("#qc-filter-tags");
        const openAxes = new Set(
            [...chipHost.querySelectorAll("details[open]")].map((details) => details.dataset.axis)
        );
        chipHost.innerHTML = AXES.map(([key, label]) => {
            const counts = new Map();
            cardsInDeck.forEach((card) => {
                const value = card[key];
                if (value) counts.set(value, (counts.get(value) || 0) + 1);
            });
            if (!counts.size) return "";
            const chips = [...counts.entries()]
                .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
                .map(([value, count]) => {
                    const tag = `${key}::${value}`;
                    return `<button type="button" class="qc-filter-chip" data-tag="${esc(tag)}" aria-pressed="${state.draftFilters.tags.has(tag)}">${esc(value)} <small>${count}</small></button>`;
                })
                .join("");
            return `<details data-axis="${key}" ${openAxes.has(key) ? "open" : ""}><summary>${label} (${counts.size})</summary>${chips}</details>`;
        }).join("") || '<p class="hint">Import or add cards to see classification values.</p>';
        const matches = cardsInDeck.filter((card) => pass(card, state.draftFilters)).length;
        const selected = [...state.draftFilters.tags].map((tag) => {
            const [axis, ...value] = tag.split("::");
            return `${AXES.find(([key]) => key === axis)?.[1] ?? axis}: ${value.join("::")}`;
        });
        const selectedText = selected.length ? ` · ${selected.join(" · ")}` : "";
        const summary = $("#filters [aria-labelledby='active-filters-heading'] p");
        const pending = JSON.stringify(serializeFilters(state.draftFilters)) !== JSON.stringify(serializeFilters(state.activeFilters));
        summary.textContent = `${matches} of ${cardsInDeck.length} cards match${pending ? " · changes not applied" : " · applied"}${selectedText}`;
    }

    function serializeFilters(filters) {
        return {
            ...filters,
            confidence: [...filters.confidence].sort(),
            tags: [...filters.tags].sort()
        };
    }

    function applyFilters(target) {
        readDraftFromInputs();
        state.activeFilters = {
            ...state.draftFilters,
            confidence: new Set(state.draftFilters.confidence),
            tags: new Set(state.draftFilters.tags)
        };
        state.routeSkipReset = true;
        window.location.hash = target;
        if (window.location.hash === `#${target}`) route();
    }

    function resetPageFilters() {
        state.draftFilters = freshFilters();
        state.activeFilters = freshFilters();
        writeFiltersToInputs(state.draftFilters);
        renderFilterPanel();
    }

    function sortCards(items) {
        const key = $("#sort").value;
        const direction = state.sortDirection;
        const confidence = (card) => CONFIDENCE[card.confidence] || 0;
        return [...items].sort((left, right) => {
            let a = key === "confidence" ? confidence(left) : left[key];
            let b = key === "confidence" ? confidence(right) : right[key];
            if (key === "year") {
                a = a ?? -Infinity;
                b = b ?? -Infinity;
                return (a - b) * direction;
            }
            return String(a ?? "").localeCompare(String(b ?? ""), undefined, {
                numeric: true,
                sensitivity: "base"
            }) * direction;
        });
    }

    function ensureBrowseLayout(page) {
        if ($("#qc-browse-layout", page)) return;

        const live = page.querySelector("[aria-live]");
        live.id = "qc-results-count";
        const options = page.querySelector('[aria-label="Card display options"]');
        const placeholder = [...page.querySelectorAll("p")]
            .find((paragraph) => paragraph.textContent.includes("No cards to display yet"));
        const layout = document.createElement("div");
        layout.id = "qc-browse-layout";
        layout.className = "qc-browse-layout";

        const sidebar = document.createElement("aside");
        sidebar.className = "qc-browse-sidebar";
        sidebar.setAttribute("aria-label", "Browse filters");
        sidebar.innerHTML = `
            <form id="qc-browse-filter-form">
                <div class="qc-sidebar-heading">
                    <h3 id="qc-sidebar-heading">Filter cards</h3>
                    <button type="button" id="qc-sidebar-close" aria-label="Close filters">×</button>
                </div>
                <label for="qc-sidebar-query">Search cards
                    <input id="qc-sidebar-query" type="search" placeholder="Names, topics, references…">
                </label>
                <label for="qc-facet-search">Find a tag
                    <input id="qc-facet-search" type="search" placeholder="Filter tag lists…">
                </label>
                <label for="qc-sidebar-mode">Match tags
                    <select id="qc-sidebar-mode">
                        <option value="facets">All groups; any tag within a group</option>
                        <option value="any">Any selected tag</option>
                        <option value="all">Every selected tag</option>
                    </select>
                </label>
                <div id="qc-sidebar-selected" class="qc-selected-filters" aria-live="polite"></div>
                <div id="qc-sidebar-facets"></div>
                <p id="qc-sidebar-status" class="qc-sidebar-status" aria-live="polite"></p>
                <div class="qc-sidebar-actions">
                    <button type="submit">Apply filters</button>
                    <button type="button" id="qc-sidebar-clear">Clear all filters</button>
                    <a href="#filters">More filter options</a>
                </div>
            </form>
        `;

        const results = document.createElement("div");
        results.className = "qc-browse-main";
        layout.append(sidebar, results);
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.id = "qc-browse-toggle";
        toggle.className = "qc-browse-toggle";
        toggle.setAttribute("aria-controls", "qc-browse-sidebar");
        results.append(toggle, live, options);
        if (placeholder) results.append(placeholder);
        page.append(layout);
        sidebar.id = "qc-browse-sidebar";
        toggle.addEventListener("click", () => setBrowseFiltersOpen(!state.browseFiltersOpen));

        sidebar.addEventListener("submit", (event) => {
            event.preventDefault();
            writeFiltersToInputs(state.draftFilters);
            applyFilters(window.location.hash === "#graph" ? "graph" : "results");
        });
        sidebar.addEventListener("input", (event) => {
            if (event.target.id === "qc-facet-search") {
                renderBrowseSidebar();
            } else if (event.target.id === "qc-sidebar-query") {
                state.draftFilters.q = event.target.value;
                $("#q").value = event.target.value;
                renderBrowseSidebar();
                renderFilterPanel();
            }
        });
        sidebar.addEventListener("change", (event) => {
            if (event.target.matches("input[data-tag]")) {
                const tag = event.target.dataset.tag;
                if (event.target.checked) state.draftFilters.tags.add(tag);
                else state.draftFilters.tags.delete(tag);
            } else if (event.target.id === "qc-sidebar-mode") {
                state.draftFilters.mode = event.target.value;
            } else {
                return;
            }
            renderBrowseSidebar();
            renderFilterPanel();
        });
        sidebar.addEventListener("click", (event) => {
            if (event.target.closest("#qc-sidebar-close")) {
                setBrowseFiltersOpen(false);
                return;
            }
            const remove = event.target.closest("[data-remove-tag]");
            if (remove) {
                state.draftFilters.tags.delete(remove.dataset.removeTag);
                renderBrowseSidebar();
                renderFilterPanel();
                return;
            }
            if (event.target.closest("#qc-sidebar-clear")) clearBrowseFilters();
        });
        setBrowseFiltersOpen(state.browseFiltersOpen);
    }

    function setBrowseFiltersOpen(isOpen) {
        state.browseFiltersOpen = isOpen;
        const sidebar = $(".qc-browse-sidebar");
        const layout = sidebar?.closest(".qc-browse-layout");
        if (!sidebar || !layout) return;
        sidebar.hidden = !isOpen;
        layout.classList.toggle("qc-browse-layout--closed", !isOpen);
        document.querySelectorAll(".qc-browse-toggle").forEach((toggle) => {
            toggle.textContent = isOpen ? "Hide filters" : "Show filters";
            toggle.setAttribute("aria-expanded", String(isOpen));
        });
    }

    function renderBrowseSidebar() {
        const sidebar = $(".qc-browse-sidebar");
        if (!sidebar) return;

        const query = $("#qc-sidebar-query");
        if (document.activeElement !== query) query.value = state.draftFilters.q;
        $("#qc-sidebar-mode").value = state.draftFilters.mode;

        const facetHost = $("#qc-sidebar-facets");
        const focusedTag = document.activeElement?.dataset.tag;
        const openAxes = new Set(
            [...facetHost.querySelectorAll("details[open]")].map((details) => details.dataset.axis)
        );
        const firstRender = facetHost.dataset.rendered !== "true";
        const cardsInDeck = cards();
        const facetQuery = $("#qc-facet-search").value.trim().toLocaleLowerCase();

        facetHost.innerHTML = AXES.map(([axis, label], axisIndex) => {
            const counts = new Map();
            cardsInDeck.forEach((card) => {
                const value = card[axis];
                if (value) counts.set(value, (counts.get(value) || 0) + 1);
            });
            if (!counts.size) return "";

            const selectedInAxis = new Set(
                [...state.draftFilters.tags].filter((tag) => tag.startsWith(`${axis}::`))
            );
            const tagsForOtherAxes = new Set(
                [...state.draftFilters.tags].filter((tag) => !tag.startsWith(`${axis}::`))
            );
            const facetFilters = { ...state.draftFilters, tags: tagsForOtherAxes };
            const options = [...counts.entries()]
                .sort((left, right) => left[0].localeCompare(right[0], undefined, {
                    numeric: true,
                    sensitivity: "base"
                }))
                .filter(([value]) => !facetQuery || value.toLocaleLowerCase().includes(facetQuery)
                    || selectedInAxis.has(`${axis}::${value}`))
                .map(([value]) => {
                    const tag = `${axis}::${value}`;
                    const selected = selectedInAxis.has(tag);
                    const count = cardsInDeck.filter((card) =>
                        pass(card, facetFilters) && card[axis] === value
                    ).length;
                    return `<label class="qc-facet-option">
                        <input type="checkbox" data-tag="${esc(tag)}" ${selected ? "checked" : ""} ${count === 0 && !selected ? "disabled" : ""}>
                        <span>${esc(value)}</span>
                        <span class="qc-facet-count">${count}</span>
                    </label>`;
                }).join("");

            const open = openAxes.has(axis)
                || selectedInAxis.size > 0
                || firstRender && axisIndex < 2;
            return `<details class="qc-facet-group" data-axis="${axis}" ${open ? "open" : ""}>
                <summary>${esc(label)}<span class="qc-facet-count">${selectedInAxis.size ? `${selectedInAxis.size} selected` : counts.size}</span></summary>
                <div class="qc-facet-options">${options || '<span class="qc-sidebar-muted">No matching tags.</span>'}</div>
            </details>`;
        }).join("") || '<p class="qc-sidebar-muted">No classification tags in this deck.</p>';
        facetHost.dataset.rendered = "true";
        if (focusedTag) {
            const focusedInput = [...facetHost.querySelectorAll("input[data-tag]")]
                .find((input) => input.dataset.tag === focusedTag);
            focusedInput?.focus({ preventScroll: true });
        }

        const selectedHost = $("#qc-sidebar-selected");
        selectedHost.innerHTML = [...state.draftFilters.tags].map((tag) => {
            const [axis, ...parts] = tag.split("::");
            const label = AXES.find(([key]) => key === axis)?.[1] ?? axis;
            return `<button type="button" data-remove-tag="${esc(tag)}" aria-label="Remove ${esc(label)}: ${esc(parts.join("::"))}">
                ${esc(parts.join("::"))} ×
            </button>`;
        }).join("");
        const matches = cardsInDeck.filter((card) => pass(card, state.draftFilters)).length;
        const pending = JSON.stringify(serializeFilters(state.draftFilters))
            !== JSON.stringify(serializeFilters(state.activeFilters));
        $("#qc-sidebar-status").textContent = `${matches} of ${cardsInDeck.length} cards match${pending ? " · apply to update results" : " · filters applied"}`;
        sidebar.querySelector('[type="submit"]').disabled = !pending;
    }

    function clearBrowseFilters() {
        state.draftFilters = freshFilters();
        state.activeFilters = freshFilters();
        state.showLimit = 300;
        $("#qc-facet-search").value = "";
        writeFiltersToInputs(state.draftFilters);
        renderFilterPanel();
        renderBrowseSidebar();
        if (window.location.hash === "#graph") renderGraph();
        else renderResults();
    }

    function renderResults() {
        preserveScroll(renderResultsContent);
    }

    function renderResultsContent() {
        const page = $("#results");
        ensureBrowseLayout(page);
        const sidebar = $(".qc-browse-sidebar");
        if (sidebar) $("#qc-browse-layout").insertBefore(sidebar, $(".qc-browse-main", page));
        setBrowseFiltersOpen(state.browseFiltersOpen);
        renderBrowseSidebar();
        let toolbar = $("#qc-results-toolbar");
        if (!toolbar) {
            toolbar = document.createElement("div");
            toolbar.id = "qc-results-toolbar";
            toolbar.className = "qc-toolbar";
            page.querySelector('[aria-label="Card display options"]').append(toolbar);
        }
        toolbar.innerHTML = `
            <label>Deck
                <select id="qc-deck-select">${state.data.decks.map((item, index) =>
                    `<option value="${index}" ${index === state.data.active ? "selected" : ""}>${esc(item.name)} (${item.algorithms.length})</option>`
                ).join("")}</select>
            </label>
            <button type="button" id="qc-new-deck">New deck</button>
            <button type="button" id="qc-rename-deck">Rename</button>
            <button type="button" id="qc-delete-deck">Delete deck</button>
            <button type="button" id="qc-sort-direction" aria-label="Toggle sort direction">${state.sortDirection > 0 ? "Ascending ↑" : "Descending ↓"}</button>
        `;
        ["qc-new-deck", "qc-rename-deck", "qc-delete-deck"].forEach((id) => {
            $(`#${id}`).disabled = state.mode !== "sandbox";
        });
        $("#qc-deck-select").onchange = (event) => switchDeck(Number(event.target.value));
        $("#qc-new-deck").onclick = createDeck;
        $("#qc-rename-deck").onclick = renameDeck;
        $("#qc-delete-deck").onclick = deleteDeck;
        $("#qc-sort-direction").onclick = () => {
            state.sortDirection *= -1;
            renderResults();
        };
        $("#sort").value = state.sort;
        $("#view").value = state.view;
        $("#sort").onchange = (event) => {
            state.sort = event.target.value;
            renderResults();
        };
        $("#view").onchange = (event) => {
            state.view = event.target.value;
            renderResults();
        };

        const live = page.querySelector("#qc-results-count");
        live.textContent = `${visibleCards().length} of ${cards().length} cards match the applied filters.`;
        const emptyPlaceholder = [...page.querySelectorAll("p")]
            .find((paragraph) => paragraph.textContent.includes("No cards to display yet"));
        if (emptyPlaceholder) emptyPlaceholder.hidden = true;
        let host = $("#qc-results");
        if (!host) {
            host = document.createElement("div");
            host.id = "qc-results";
            page.querySelector('[aria-label="Card display options"]').after(host);
            host.addEventListener("click", selectResult);
            host.addEventListener("keydown", (event) => {
                if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-card-id]")) {
                    event.preventDefault();
                    selectCard(event.target.dataset.cardId);
                }
            });
        }
        const shown = sortCards(visibleCards()).slice(0, state.showLimit);
        if (!shown.length) {
            host.innerHTML = '<p>No cards match the applied filters. Try changing or clearing the filters.</p>';
            renderDetail(host);
            return;
        }
        if (state.view === "table") {
            host.innerHTML = `<div><table><thead><tr>
                <th>Name</th><th>Category</th><th>Technique</th><th>Year</th><th>Confidence</th><th>Status</th><th>Links</th>
            </tr></thead><tbody>${shown.map((card) => `
                <tr class="qc-card" data-card-id="${esc(card.id)}" tabindex="0" role="button" aria-current="${card.id === state.currentId}">
                    <td>${esc(card.name)}</td><td>${esc(card.category)}</td><td>${esc(card.technique)}</td>
                    <td>${esc(card.year ?? "")}</td><td>${esc(card.confidence)}</td><td>${esc(card.status)}</td><td>${card.related.length}</td>
                </tr>`).join("")}</tbody></table></div>`;
        } else {
            host.innerHTML = `<div class="qc-results-grid">${shown.map((card) => `
                <article class="qc-card" data-card-id="${esc(card.id)}" tabindex="0" role="button" aria-current="${card.id === state.currentId}">
                    <h3>${esc(card.name)}</h3>
                    <p>${esc(card.problem || card.mechanism || "")}</p>
                    <div class="qc-card-meta">
                        <span>${esc(card.category)}</span><span>${esc(card.year ?? "")}</span>
                        <span>${esc(card.confidence)}</span><span>${card.related.length} links</span>
                    </div>
                </article>
            `).join("")}</div>`;
        }
        if (visibleCards().length > shown.length) {
            host.insertAdjacentHTML("beforeend", `<button type="button" id="qc-show-more">Show more (${shown.length} of ${visibleCards().length})</button>`);
        }
        $("#qc-show-more")?.addEventListener("click", () => {
            state.showLimit += 300;
            renderResults();
        });
        renderDetail(host);
    }

    function selectResult(event) {
        const cardElement = event.target.closest("[data-card-id]");
        if (cardElement) selectCard(cardElement.dataset.cardId);
    }

    function selectCard(id) {
        state.currentId = id;
        renderResults();
    }

    function stepCard(direction) {
        const ordered = sortCards(visibleCards());
        if (!ordered.length) return;
        const currentIndex = ordered.findIndex((card) => card.id === state.currentId);
        const nextIndex = currentIndex < 0
            ? direction > 0 ? 0 : ordered.length - 1
            : (currentIndex + direction + ordered.length) % ordered.length;
        selectCard(ordered[nextIndex].id);
    }

    function renderDetail(host) {
        const card = currentCard();
        if (!card) {
            $("#qc-card-detail")?.remove();
            return;
        }
        let detail = $("#qc-card-detail");
        if (!detail) {
            detail = document.createElement("article");
            detail.id = "qc-card-detail";
            detail.className = "qc-detail";
            host.append(detail);
        }
        const rows = [
            ["ID", card.id], ["Category", card.category], ["Subcategory", card.subcategory],
            ...AXES.slice(1).map(([key, label]) => [label, card[key]]),
            ["Year", card.year], ["Confidence", card.confidence], ["Status", card.status],
            ["Aliases", card.aliases], ["Authors", card.authors], ["Problem", card.problem],
            ["Mechanism", card.mechanism], ["Primitives", card.primitives],
            ["Input model", card.input_model], ["Quantum complexity", card.quantum_complexity],
            ["Classical baseline", card.classical_baseline], ["Speedup type", card.speedup.type],
            ["Speedup evidence", card.speedup.proven], ["Speedup note", card.speedup.note],
            ["Hardware era", card.hardware_era], ["Caveats", card.caveats],
            ["Open questions", card.open_questions], ["Applications", card.applications],
            ["Evidence basis", card.evidence_basis]
        ];
        const refs = card.references.length
            ? `<h4>References</h4><ul>${card.references.map((reference) => {
                const links = referenceLinks(reference);
                const isUrlOnly = /^https?:\/\/\S+$/i.test(reference.locator);
                const titleHtml = links.length
                    ? `<a href="${esc(links[0].url)}" target="_blank" rel="noopener">${esc(reference.title)}</a>`
                    : esc(reference.title);
                const locatorHtml = reference.locator && !isUrlOnly ? ` — ${esc(reference.locator)}` : "";
                const linksHtml = links.length
                    ? ` <span class="qc-ref-links">${links.map((link) =>
                        `<a href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.label)}</a>`
                    ).join(" · ")}</span>`
                    : "";
                return `<li>${titleHtml}${locatorHtml}${linksHtml}</li>`;
            }).join("")}</ul>`
            : "";
        const related = card.related.length
            ? `<h4>Related</h4><ul>${card.related.map((id) => {
                const match = cards().find((item) => item.id === id);
                return `<li>${match ? `<button type="button" data-related-id="${esc(id)}">${esc(match.name)}</button>` : esc(id)}</li>`;
            }).join("")}</ul>`
            : "";
        detail.innerHTML = `
            <div class="qc-actions">
                <button type="button" data-step="-1" aria-label="Previous matching card">←</button>
                <button type="button" data-step="1" aria-label="Next matching card">→</button>
                <h3>${esc(card.name)}</h3>
                ${state.mode === "sandbox" ? `
                    <button type="button" data-action="edit">Edit</button>
                    <button type="button" data-action="duplicate">Duplicate</button>
                    <button type="button" data-action="send">Copy / move…</button>
                    <button type="button" data-action="delete">Delete</button>
                ` : '<span class="qc-sidebar-muted">Official data · read-only</span>'}
            </div>
            <div class="qc-detail-grid">${rows.filter(([, value]) => value != null && value !== "").map(([label, value]) =>
                `<div><strong>${esc(label)}:</strong> ${esc(Array.isArray(value) ? value.join(", ") : value)}</div>`
            ).join("")}</div>
            ${related}${refs}
        `;
        detail.onclick = (event) => {
            const relatedButton = event.target.closest("[data-related-id]");
            if (relatedButton) selectCard(relatedButton.dataset.relatedId);
            const step = event.target.closest("[data-step]");
            if (step) stepCard(Number(step.dataset.step));
            const action = event.target.closest("[data-action]")?.dataset.action;
            if (action === "edit") 
                openEditor(card.id);
            if (action === "duplicate") 
                duplicateCard(card.id);
            if (action === "send") 
                copyOrMoveCard(card.id);
            if (action === "delete") 
                removeCard(card.id);
        };
    }

    function valueInput(card, [key, label, type]) {
        let value = get(card, key);
        if (type === "list") value = (value || []).join("\n");
        else if (type === "refs") value = (value || []).map((reference) =>
            reference.locator ? `${reference.title} | ${reference.locator}` : reference.title
        ).join("\n");
        else value ??= "";
        if (type === "select") {
            return `<label>${label}<select name="${key}"><option value="">Unspecified</option>${["high", "medium", "low"].map((item) =>
                `<option value="${item}" ${item === value ? "selected" : ""}>${item}</option>`
            ).join("")}</select></label>`;
        }
        if (type === "area" || type === "list" || type === "refs") {
            return `<label>${label}<textarea name="${key}" rows="${type === "area" ? 3 : 4}">${esc(value)}</textarea></label>`;
        }
        if (key === "speedup.proven") {
            const normalized = value === true ? "true" : value === false ? "false" : String(value);
            return `<label>${label}<select name="${key}">
                <option value="">Unspecified</option><option value="true" ${normalized === "true" ? "selected" : ""}>Proven</option>
                <option value="false" ${normalized === "false" ? "selected" : ""}>Not proven</option>
                <option value="conditional" ${normalized && normalized !== "true" && normalized !== "false" ? "selected" : ""}>Conditional / other</option>
            </select></label>`;
        }
        return `<label>${label}<input name="${key}" type="${type === "number" ? "number" : "text"}" value="${esc(value)}"></label>`;
    }

    function blankCard() {
        return normalizeCard({
            id: uniqueId("new-card", cards()),
            name: "",
            aliases: [],
            category: "",
            year: null,
            authors: [],
            related: [],
            references: [],
            speedup: { type: "", proven: "", note: "" },
            confidence: ""
        });
    }

    function renderEditor(card) {
        const page = $("#add");
        const form = page.querySelector("form");
        form.action = "#add";
        form.method = "post";
        form.innerHTML = `
            <fieldset><legend>Algorithm details</legend><div class="qc-form-grid">
                ${FIELDS.filter(([key]) => ["id", "name", "aliases", "year", "authors", "problem", "mechanism", "primitives", "input_model", "quantum_complexity", "classical_baseline"].includes(key))
                    .map((field) => valueInput(card, field)).join("")}
            </div></fieldset>
            <fieldset><legend>Classification</legend><div class="qc-form-grid">
                ${FIELDS.filter(([key]) => ["category", "subcategory", "technique", "speedup_class", "complexity_framework", "application_domain", "hardware_regime", "material_domain", "computational_model"].includes(key))
                    .map((field) => valueInput(card, field)).join("")}
            </div></fieldset>
            <fieldset><legend>Evidence and references</legend><div class="qc-form-grid">
                ${FIELDS.filter(([key]) => ["speedup.type", "speedup.proven", "speedup.note", "hardware_era", "status", "caveats", "open_questions", "applications", "related", "references", "evidence_basis", "confidence"].includes(key))
                    .map((field) => valueInput(card, field)).join("")}
            </div></fieldset>
            <div class="qc-actions"><button type="submit">${state.editingId ? "Save changes" : "Add card"}</button><a href="#results">Cancel</a></div>
        `;
        form.onsubmit = (event) => {
            event.preventDefault();

            if (!requireSandbox("save card changes")) 
                return;

            const updated = clone(card);
            for (const [key, , type] of FIELDS) {
                const input = form.elements.namedItem(key);

                if (!input) 
                    continue;

                let value = input.value.trim();


                if (type === "list") 
                    value = splitLines(value);
                else if (type === "refs") 
                    value = normalizeReferences(value);
                else if (type === "number") 
                    value = value === "" ? null : Number(value);
                else if (key === "speedup.proven") {
                    value = value === "true" ? true : value === "false" ? false : value;
                }
                put(updated, key, value);
            }
            if (!updated.name.trim()) {
                $("#algorithm-name")?.focus();
                alert("Name is required.");
                return;
            }
            if (!updated.id.trim()) {
                alert("ID is required.");
                return;
            }
            const duplicate = cards().some((item) => item.id === updated.id && item.id !== state.editingId);
            if (duplicate) {
                alert("Another card in this deck already uses that ID.");
                return;
            }
            updated.name = updated.name.trim();
            updated.speedup ??= {};
            const index = cards().findIndex((item) => item.id === state.editingId);
            if (index >= 0) {
                const oldId = cards()[index].id;
                if (oldId !== updated.id) {
                    cards().forEach((item) => {
                        item.related = (item.related || []).map((relatedId) => relatedId === oldId ? updated.id : relatedId);
                    });
                }
                cards()[index] = updated;
            }
            else cards().push(updated);
            if (updated.category) 
                deck().categories[updated.category] ??= "";
            state.currentId = updated.id;
            state.editingId = null;
            persist();
            window.location.hash = "results";
        };
    }

    function openEditor(id = null) {
        if (!requireSandbox("create or edit cards")) return;
        const existing = id ? cards().find((card) => card.id === id) : null;
        state.editingId = existing?.id ?? null;
        if (existing) 
            state.currentId = existing.id;
        if (window.location.hash === "#add") 
            route();
        else 
            window.location.hash = "add";
    }

    function uniqueId(base, list = cards()) {
        let result = base;
        let number = 2;
        while (list.some((item) => item.id === result)) 
            result = `${base}-${number++}`;
        return result;
    }

    function duplicateCard(id) {
        if (!requireSandbox("duplicate cards")) return;
        const original = cards().find((card) => card.id === id);
        if (!original) return;
        const copy = clone(original);
        copy.id = uniqueId(`${copy.id}-copy`);
        copy.name = `${copy.name} (copy)`;
        cards().push(copy);
        state.currentId = copy.id;
        persist();
        renderResults();
    }

    function copyOrMoveCard(id) {
        if (!requireSandbox("copy or move cards")) return;
        const source = cards().find((card) => card.id === id);
        const destinations = state.data.decks
            .map((item, index) => ({ item, index }))
            .filter(({ index }) => index !== state.data.active);
        if (!source || !destinations.length) {
            alert("Create another deck before copying or moving a card.");
            return;
        }
        const choices = destinations.map(({ item }, index) => `${index + 1}. ${item.name}`).join("\n");
        const selected = Number(prompt(`Choose a destination deck:\n${choices}`, "1"));
        if (!Number.isInteger(selected) || selected < 1 || selected > destinations.length) return;
        const { item: target } = destinations[selected - 1];
        const mode = prompt("Type copy or move:", "copy")?.trim().toLowerCase();
        if (mode !== "copy" && mode !== "move") return;
        const copy = clone(source);
        copy.id = uniqueId(copy.id, target.algorithms);
        target.algorithms.push(copy);
        if (copy.category) target.categories[copy.category] ??= deck().categories[copy.category] || "";
        if (mode === "move") {
            const index = cards().findIndex((card) => card.id === id);
            if (index >= 0) cards().splice(index, 1);
            cards().forEach((card) => {
                card.related = (card.related || []).filter((related) => related !== id);
            });
            state.currentId = cards()[Math.min(index, cards().length - 1)]?.id ?? null;
        }
        persist();
        renderAll();
    }

    function removeCard(id) {
        if (!requireSandbox("delete cards")) return;
        const index = cards().findIndex((card) => card.id === id);
        if (index < 0) return;
        const item = cards()[index];
        if (!confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
        cards().splice(index, 1);
        cards().forEach((card) => {
            card.related = (card.related || []).filter((related) => related !== id);
        });
        state.currentId = cards()[Math.min(index, cards().length - 1)]?.id ?? null;
        persist();
        renderResults();
    }

    function createDeck() {
        if (!requireSandbox("create decks")) return;
        const name = prompt("Name of the new deck:");
        if (!name?.trim()) return;
        state.data.decks.push(emptyDeck(name.trim()));
        state.data.active = state.data.decks.length - 1;
        state.currentId = null;
        persist();
        renderAll();
    }

    function renameDeck() {
        if (!requireSandbox("rename decks")) return;
        const name = prompt("Rename deck:", deck().name);
        if (!name?.trim()) return;
        deck().name = name.trim();
        persist();
        renderResults();
    }

    function deleteDeck() {
        if (!requireSandbox("delete decks")) return;
        if (!confirm(`Delete deck "${deck().name}" and its ${cards().length} card(s)? This cannot be undone.`)) return;
        state.data.decks.splice(state.data.active, 1);
        if (!state.data.decks.length) state.data.decks.push(emptyDeck("My deck"));
        state.data.active = Math.min(state.data.active, state.data.decks.length - 1);
        state.currentId = null;
        persist();
        renderAll();
    }

    function switchDeck(index) {
        state.data.active = Math.max(0, Math.min(index, state.data.decks.length - 1));
        state.currentId = null;
        resetPageFilters();
        if (state.mode === "sandbox") persist();
        renderAll();
    }

    function parseImport(text, filename) {
        const json = JSON.parse(text);
        const base = filename.replace(/\.json$/i, "");
        if (Array.isArray(json)) return [normalizeDeck({ name: base, algorithms: json }, base)];
        if (Array.isArray(json.decks)) {
            return json.decks
                .filter((item) => Array.isArray(item.algorithms))
                .map((item, index) => normalizeDeck(item, `${base} ${index + 1}`));
        }
        if (Array.isArray(json.algorithms)) return [normalizeDeck(json, base)];
        throw new Error("Expected an array of cards, a deck, or a deck bundle.");
    }

    function setupImportExport() {
        const input = $("#import-file");
        input.multiple = true;
        input.addEventListener("change", async () => {
            if (!requireSandbox("import cards")) {
                input.value = "";
                return;
            }
            const files = [...(input.files || [])];
            input.value = "";
            if (!files.length) return;
            try {
                const incoming = [];
                const invalid = [];
                for (const file of files) {
                    try {
                        incoming.push(...parseImport(await file.text(), file.name));
                    } catch (error) {
                        invalid.push(`${file.name}: ${error.message}`);
                    }
                }
                if (invalid.length) alert(`Some files could not be imported:\n${invalid.join("\n")}`);
                if (!incoming.length) throw new Error("No valid decks were found.");
                const merge = cards().length > 0 && confirm("Merge imported cards into the current deck? Choose Cancel to create new deck(s).");
                if (merge) {
                    const existing = new Map(cards().map((card, index) => [card.id, index]));
                    incoming.forEach((item) => {
                        Object.assign(deck().categories, item.categories);
                        item.algorithms.forEach((card) => {
                            const index = existing.get(card.id);
                            if (index == null) {
                                if (cards().some((known) => known.id === card.id)) card.id = uniqueId(card.id);
                                cards().push(card);
                            } else if (confirm(`Replace existing card "${card.id}"? Choose Cancel to import as a copy.`)) {
                                cards()[index] = card;
                            } else {
                                card.id = uniqueId(card.id);
                                cards().push(card);
                            }
                        });
                    });
                } else {
                    state.data.decks.push(...incoming);
                    state.data.active = state.data.decks.length - incoming.length;
                }
                state.currentId = cards()[0]?.id ?? null;
                persist();
                renderAll();
            } catch (error) {
                console.error("Import failed.", error);
                alert(`Import failed: ${error.message}`);
            }
        });
        const actions = document.querySelector('[aria-label="Card collection actions"]');
        const exportButton = [...actions.querySelectorAll("button")].find((button) => button.id !== "add-card-button");
        exportButton.id = "qc-export-button";
        exportButton.addEventListener("click", exportDeck);
    }

    function exportDeck() {
        const scope = prompt("Export scope: card, filtered, deck, or all", "all");
        if (!scope) return;
        const selectedScope = scope.toLowerCase();
        if (!["card", "filtered", "deck", "all"].includes(selectedScope)) {
            alert("Choose card, filtered, deck, or all.");
            return;
        }
        const format = prompt("Export format: json, jsonl, csv, md, or html", "json");
        if (!format) return;
        const selected = format.toLowerCase();
        if (!["json", "jsonl", "csv", "md", "html"].includes(selected)) {
            alert("Choose json, jsonl, csv, md, or html.");
            return;
        }
        const groups = selectedScope === "all"
            ? state.data.decks
            : [{
                ...deck(),
                algorithms: selectedScope === "card"
                    ? (currentCard() ? [currentCard()] : [])
                    : selectedScope === "filtered"
                        ? visibleCards()
                        : cards()
            }];
        if (!groups.some((item) => item.algorithms.length)) {
            alert("There are no cards in that export scope.");
            return;
        }
        const bundle = {
            format: "quantum-cards-bundle",
            decks: groups.map((item) => ({
                name: item.name,
                metadata: item.metadata,
                categories: item.categories,
                algorithms: item.algorithms
            }))
        };
        let content;
        let mime;
        if (selected === "json") {
            content = selectedScope === "all"
                ? JSON.stringify(bundle, null, 2)
                : JSON.stringify({
                    name: groups[0].name,
                    metadata: groups[0].metadata,
                    categories: groups[0].categories,
                    algorithms: groups[0].algorithms
                }, null, 2);
            mime = "application/json";
        } else if (selected === "jsonl") {
            content = groups.flatMap((item) => item.algorithms.map((card) =>
                JSON.stringify({ deck: item.name, ...card })
            )).join("\n");
            mime = "application/x-ndjson";
        } else if (selected === "csv") {
            const fields = FIELDS.map(([key]) => key);
            const quote = (value) => {
                const text = String(value ?? "");
                return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
            };
            content = [["deck", ...fields], ...groups.flatMap((item) =>
                item.algorithms.map((card) => [
                    item.name,
                    ...FIELDS.map(([key]) => {
                        const value = get(card, key);
                        return Array.isArray(value) ? value.join("; ") : value && typeof value === "object" ? JSON.stringify(value) : value ?? "";
                    })
                ])
            )].map((row) => row.map(quote).join(",")).join("\r\n");
            mime = "text/csv";
        } else if (selected === "md") {
            content = groups.map((item) => `# ${item.name}\n\n${item.algorithms.map((card) =>
                `## ${card.name}\n\n${FIELDS.filter(([key]) => key !== "name").map(([key, label]) => {
                    const value = get(card, key);
                    return value == null || value === "" || (Array.isArray(value) && !value.length)
                        ? ""
                        : `**${label}:** ${Array.isArray(value) ? value.join(", ") : JSON.stringify(value)}\n`;
                }).filter(Boolean).join("\n")}`
            ).join("\n---\n\n")}`).join("\n\n");
            mime = "text/markdown";
        } else {
            content = `<!doctype html><meta charset="utf-8"><title>Quantum cards</title><main>${groups.map((item) =>
                `<h1>${esc(item.name)}</h1>${item.algorithms.map((card) =>
                    `<article><h2>${esc(card.name)}</h2>${FIELDS.filter(([key]) => key !== "name").map(([key, label]) =>
                        `<p><strong>${esc(label)}:</strong> ${esc(JSON.stringify(get(card, key) ?? ""))}</p>`
                    ).join("")}</article>`
                ).join("")}`
            ).join("")}</main>`;
            mime = "text/html";
        }
        const blob = new Blob([content], { type: `${mime};charset=utf-8` });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `quantum-cards-${selectedScope}.${selected}`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function renderGraph() {
        preserveScroll(renderGraphContent);
    }

    function renderGraphContent() {
        const resultsPage = $("#results");
        ensureBrowseLayout(resultsPage);
        const sidebar = $(".qc-browse-sidebar");
        const browseLayout = $("#qc-browse-layout");
        if (sidebar) browseLayout.insertBefore(sidebar, $(".qc-browse-main", browseLayout));

        const section = $("#graph");
        section.innerHTML = `
            <h2>Algorithm relationship graph</h2>
            <p>Explore related cards and shared classification values, or filter the collection beside the graph.</p>
            <button type="button" id="qc-graph-browse-toggle" class="qc-browse-toggle" aria-controls="qc-browse-sidebar"></button>
            <div id="qc-graph-filter-layout" class="qc-browse-layout">
                <div id="qc-graph-filter-slot"></div>
                <div id="qc-graph"></div>
            </div>
        `;
        $("#qc-graph-filter-slot").append(sidebar);
        $("#qc-graph-browse-toggle").addEventListener(
            "click",
            () => setBrowseFiltersOpen(!state.browseFiltersOpen)
        );
        setBrowseFiltersOpen(state.browseFiltersOpen);
        renderBrowseSidebar();
        state.graphApi.render($("#qc-graph"), {
            groups: allDeckGroups(),
            axes: AXES,
            matches: (card) => pass(card, state.activeFilters),
            toggleTag: (tag) => {
                state.draftFilters.tags.has(tag)
                    ? state.draftFilters.tags.delete(tag)
                    : state.draftFilters.tags.add(tag);
                renderFilterPanel();
                renderBrowseSidebar();
                state.graphApi.render($("#qc-graph"), graphOptions());
            },
            onOpen: (deckId, cardId) => {
                const index = state.data.decks.findIndex((item) => item.id === deckId);
                if (index >= 0) state.data.active = index;
                state.currentId = cardId;
                window.location.hash = "results";
                route();
            }
        });
    }

    function graphOptions() {
        return {
            groups: allDeckGroups(),
            axes: AXES,
            matches: (card) => pass(card, state.activeFilters),
            toggleTag: (tag) => {
                state.draftFilters.tags.has(tag)
                    ? state.draftFilters.tags.delete(tag)
                    : state.draftFilters.tags.add(tag);
                renderFilterPanel();
                renderBrowseSidebar();
                state.graphApi.render($("#qc-graph"), graphOptions());
            },
            onOpen: (deckId, cardId) => {
                const index = state.data.decks.findIndex((item) => item.id === deckId);
                if (index >= 0) state.data.active = index;
                state.currentId = cardId;
                window.location.hash = "results";
                route();
            }
        };
    }

    function renderAll() {
        renderFilterPanel();
        if (window.location.hash === "#results") renderResults();
        if (window.location.hash === "#graph") renderGraph();
    }

    function route() {
        const pages = [...document.querySelectorAll("main > section[id], main > aside[id]")];
        const routeId = window.location.hash.slice(1);
        const activePage = pages.find((page) => page.id === routeId) || $("#intro");
        if (activePage.id === "add" && state.mode !== "sandbox") {
            alert("Official data is read-only. Switch to Sandbox to create or edit cards.");
            window.location.hash = "results";
            return;
        }
        const previous = window.QuantumCards?.currentPage;
        if (previous === "add" && activePage.id !== "add") state.editingId = null;
        if (!state.routeSkipReset && (previous === "results" && routeId === "graph" || previous === "graph" && routeId === "results")) {
            resetPageFilters();
        }
        state.routeSkipReset = false;
        pages.forEach((page) => { page.hidden = page !== activePage; });
        window.QuantumCards.currentPage = activePage.id;
        if (activePage.id === "results") renderResults();
        if (activePage.id === "filters") renderFilterPanel();
        if (activePage.id === "graph") renderGraph();
        if (activePage.id === "community") {
            window.QuantumSubmissions.load();
        }
        if (activePage.id === "add") {
            const existing = state.editingId ? cards().find((card) => card.id === state.editingId) : null;
            renderEditor(existing ? clone(existing) : blankCard());
        }
    }

    async function init() {
        try {
            state.officialData = await loadOfficialState();
            state.sandboxData = loadSandboxState(state.officialData);
            state.data = state.mode === "sandbox" ? state.sandboxData : state.officialData;
        } catch (error) {
            console.error("Could not load the repository collection.", error);
            alert("The verified collection could not be loaded. Switch to Sandbox to import or use local data.");
        }
        setupThemeToggle();
        state.graphApi = window.QuantumGraph;
        state.currentId = cards()[0]?.id ?? null;
        setupFilterPanel();
        setupImportExport();
        setupModeSwitch();
        setupLinkDisplays();
        window.QuantumSubmissions.init();
        $("#add-card-button").addEventListener("click", () => openEditor());
        window.addEventListener("keydown", (event) => {
            if (window.location.hash !== "#results" || event.altKey || event.ctrlKey || event.metaKey) return;
            if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
            if (event.key === "ArrowRight") stepCard(1);
            if (event.key === "ArrowLeft") stepCard(-1);
        });
        window.addEventListener("hashchange", route);
        route();
    }

    window.QuantumCards = {
        init,
        route,
        get state() { return state; },
        get decks() { return state.data.decks; },
        get currentDeck() { return deck(); },
        get activeFilters() { return state.activeFilters; },
        pass,
        visibleCards,
        toggleDraftTag(tag) {
            state.draftFilters.tags.has(tag)
                ? state.draftFilters.tags.delete(tag)
                : state.draftFilters.tags.add(tag);
            renderFilterPanel();
        }
    };
})();
