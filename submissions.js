(() => {
    const $ = (selector) => document.querySelector(selector);
    const selectedCards = new Map();

    function apiUrl() {
        return window.QuantumLinks?.sharedDataApi;
    }

    function issueUrl() {
        return window.QuantumLinks?.submissionIssueUrl;
    }

    function issueBody(item) {
        const lines = [
            item.details,
            "",
            "## Submission details",
            `- Type: ${item.type}`,
            `- Created: ${item.createdAt}`
        ];

        if (item.flaggedCards.length) {
            lines.push("", "## Flagged cards");
            item.flaggedCards.forEach((card) => {
                lines.push(`- ${card.cardName} (${card.cardId}) — ${card.deckName} [${card.deckId}]`);
            });
        }

        if (item.attachment) {
            lines.push("", `## Attachment: ${item.attachment.filename}`);
            lines.push("```");
            const content = item.attachment.content.length > 15000
                ? `${item.attachment.content.slice(0, 15000)}\n\n[Attachment truncated to 15,000 characters.]`
                : item.attachment.content;
            lines.push(content);
            lines.push("```");
        }

        return lines.join("\n");
    }

    function openSubmissionIssue(item) {
        const url = issueUrl();
        if (!url) {
            throw new Error("Set submissionIssueUrl in links.js to the GitHub issue form.");
        }
        const params = new URLSearchParams({
            title: item.title,
            body: issueBody(item)
        });
        const link = document.createElement("a");
        link.href = `${url}?${params.toString()}`;
        link.target = "_blank";
        link.rel = "noopener";
        document.body.append(link);
        link.click();
        link.remove();
    }

    function cardRecords() {
        const decks = window.QuantumCards?.state?.data?.decks ?? [];
        return decks.flatMap((deck) => deck.algorithms.map((card) => ({
            deckId: deck.id,
            deckName: deck.name,
            cardId: card.id,
            cardName: card.name,
            aliases: card.aliases ?? []
        })));
    }

    function findMatchingCards() {
        const query = $("#community-search").value.trim().toLocaleLowerCase();
        if (!query) return [];
        return cardRecords().filter((record) =>
            `${record.cardName} ${record.cardId} ${record.deckName} ${record.aliases.join(" ")}`
                .toLocaleLowerCase()
                .includes(query)
        );
    }

    function cardKey(record) {
        return `${record.deckId}::${record.cardId}`;
    }

    function renderCardResults() {
        const results = $("#community-card-results");
        const query = $("#community-search").value.trim();
        const matches = findMatchingCards();
        results.replaceChildren();
        $("#community-select-matches").disabled = !query || !matches.length;
        if (!query) {
            const prompt = document.createElement("li");
            prompt.textContent = "Search by card name, alias, or ID.";
            results.append(prompt);
            return;
        }
        if (!matches.length) {
            const empty = document.createElement("li");
            empty.textContent = "No matching cards.";
            results.append(empty);
            return;
        }

        matches.slice(0, 40).forEach((record) => {
            const key = cardKey(record);
            const label = document.createElement("label");
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.dataset.cardKey = key;
            checkbox.checked = selectedCards.has(key);
            label.append(checkbox, document.createTextNode(
                `${record.cardName} — ${record.deckName}`
            ));
            const row = document.createElement("li");
            row.append(label);
            results.append(row);
        });
        if (matches.length > 40) {
            const more = document.createElement("li");
            more.textContent = `Showing 40 of ${matches.length} matches. Select matching cards to include all.`;
            results.append(more);
        }
    }

    function renderSelectedCards() {
        const list = $("#community-selected-cards");
        list.replaceChildren();
        if (!selectedCards.size) {
            const empty = document.createElement("li");
            empty.textContent = "No existing cards selected.";
            list.append(empty);
            return;
        }
        selectedCards.forEach((record, key) => {
            const row = document.createElement("li");
            const label = document.createElement("span");
            label.textContent = `${record.cardName} — ${record.deckName}`;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.dataset.removeCard = key;
            remove.setAttribute("aria-label", `Remove ${record.cardName}`);
            remove.textContent = "Remove";
            row.append(label, remove);
            list.append(row);
        });
    }

    function setupFileInput() {
        $("#community-card-file").addEventListener("change", async (event) => {
            const file = event.target.files[0];
            if (!file) return;
            const extension = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
            const contentType = file.type.toLowerCase();
            const isJson = extension === ".json" || contentType === "application/json";
            const isText = extension === ".txt" || contentType === "text/plain";
            if (!isJson && !isText) {
                $("#community-status").textContent = "Choose a .txt or .json file.";
                event.target.value = "";
                return;
            }

            let contents;
            try {
                contents = await file.text();
            } catch (error) {
                console.error("Could not read the selected submission file.", error);
                $("#community-status").textContent = "The selected file could not be read.";
                return;
            }
            if (isJson) {
                try {
                    JSON.parse(contents);
                } catch (error) {
                    console.error("The selected JSON submission is invalid.", error);
                    $("#community-status").textContent = `Invalid JSON file: ${error.message}`;
                    return;
                }
            }
            $("#community-card-data").value = contents;
            $("#community-status").textContent = `File ready: ${file.name}.`;
        });
    }

    function init() {
        const form = $("#community-form");
        if (!form) {
            throw new Error("The community submission form is missing from index.html.");
        }
        setupFileInput();
        renderCardResults();
        renderSelectedCards();
        $("#community-search").addEventListener("input", renderCardResults);
        $("#community-card-results").addEventListener("change", (event) => {
            const checkbox = event.target.closest("input[data-card-key]");
            if (!checkbox) return;
            const record = cardRecords().find((item) => cardKey(item) === checkbox.dataset.cardKey);
            if (!record) return;
            if (checkbox.checked) selectedCards.set(checkbox.dataset.cardKey, record);
            else selectedCards.delete(checkbox.dataset.cardKey);
            renderSelectedCards();
        });
        $("#community-select-matches").addEventListener("click", () => {
            findMatchingCards().forEach((record) => selectedCards.set(cardKey(record), record));
            renderCardResults();
            renderSelectedCards();
        });
        $("#community-selected-cards").addEventListener("click", (event) => {
            const button = event.target.closest("[data-remove-card]");
            if (!button) return;
            selectedCards.delete(button.dataset.removeCard);
            renderCardResults();
            renderSelectedCards();
        });
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const file = $("#community-card-file").files[0];
            const content = $("#community-card-data").value;
            submitItem(form, {
                type: "submission",
                title: $("#community-title").value,
                details: $("#community-details").value,
                flaggedCards: [...selectedCards.values()].map((record) => ({
                    deckId: record.deckId,
                    deckName: record.deckName,
                    cardId: record.cardId,
                    cardName: record.cardName
                })),
                attachment: content
                    ? { filename: file?.name || "pasted-data", content }
                    : null,
                createdAt: new Date().toISOString()
            });
        });
    }

    function submitItem(form, item) {
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        $("#community-status").textContent = "Submitting…";
        try {
            openSubmissionIssue(item);
            form.reset();
            selectedCards.clear();
            renderCardResults();
            renderSelectedCards();
            $("#community-status").textContent =
                "GitHub issue draft opened. Submit the issue on GitHub to publish it.";
        } catch (error) {
            console.error("Could not submit the community item.", error);
            $("#community-status").textContent = "The GitHub submission form could not be opened.";
        } finally {
            button.disabled = false;
        }
    }

    async function loadItems() {
        const url = apiUrl();
        if (!url) return;
        const response = await fetch(`${url}?state=open&per_page=20`, {
            headers: { "Accept": "application/json" }
        });
        if (!response.ok) {
            throw new Error(`The GitHub issues API returned HTTP ${response.status}.`);
        }
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("The GitHub issues API did not return an array.");

        const list = $("#community-list");
        list.replaceChildren();
        const entries = data
            .filter((item) => !item.pull_request)
            .map((item) => ({ title: item.title || "Community submission", url: item.html_url }));
        if (!entries.length) {
            const empty = document.createElement("li");
            empty.textContent = "No community items yet.";
            list.append(empty);
        } else {
            entries.forEach((entry) => {
                const row = document.createElement("li");
                const link = document.createElement("a");
                link.href = entry.url;
                link.target = "_blank";
                link.rel = "noopener";
                link.textContent = entry.title;
                row.append(link);
                list.append(row);
            });
        }
        $("#community-status").textContent = "Community activity loaded.";
    }

    async function load() {
        try {
            await loadItems();
        } catch (error) {
            console.error("Could not load community activity.", error);
            $("#community-status").textContent = "Community activity could not be loaded.";
        }
    }

    window.QuantumSubmissions = Object.freeze({ init, load });
})();
