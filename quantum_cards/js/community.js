/*
 * community.js — "Submissions" tab: submit a new card, flag existing cards
 * or report an issue, all in one submission.
 *
 * Nothing is sent from this page: submitting opens a pre-filled GitHub issue
 * in a new tab, and the user publishes it there. The latest open issues of
 * the repository are listed under the form. URLs live in js/config.js.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc } = QE.utils;
    const { COMMUNITY } = QE.config;
    const state = QE.state;

    const TYPES = {
        card: "New card",
        correction: "Correction",
        issue: "Issue",
        other: "Other"
    };

    /* Flagged cards: "deckId::cardId" → record */
    const selected = new Map();
    let root = null;
    /* The recent list is fetched once; "Refresh" fetches it again */
    let recentRequested = false;

    const q = (selector) => $(selector, root);

    function setStatus(html, warn = false) {
        const status = q("#cm-status");
        status.innerHTML = html;
        status.classList.toggle("warn", warn);
    }

    /* ---------- Cards of every deck ---------- */

    const keyOf = (record) => `${record.deckId}::${record.cardId}`;

    function records() {
        return state.data.decks.flatMap((deck) =>
            deck.algorithms.map((card) => ({
                deckId: deck.id,
                deckName: deck.name,
                cardId: card.id,
                cardName: card.name || card.id,
                aliases: card.aliases || []
            }))
        );
    }

    function matches() {
        const query = q("#cm-search").value.trim().toLocaleLowerCase();
        if (!query) return [];
        return records().filter((r) =>
            `${r.cardName} ${r.cardId} ${r.deckName} ${r.aliases.join(" ")}`.toLocaleLowerCase().includes(query)
        );
    }

    const recordHtml = (r) => `<span>${esc(r.cardName)} <small>${esc(r.deckName)}</small></span>`;

    function renderResults() {
        const query = q("#cm-search").value.trim();
        const found = matches();
        q("#cm-select-all").disabled = !found.length;

        let html;
        if (!query) {
            html = '<li class="hint">Search by card name, alias or ID.</li>';
        } else if (!found.length) {
            html = '<li class="hint">No matching cards.</li>';
        } else {
            html = found.slice(0, COMMUNITY.maxResults).map((r) => {
                const key = keyOf(r);
                return `<li><label class="cm-check">` +
                    `<input type="checkbox" data-card-key="${esc(key)}" ${selected.has(key) ? "checked" : ""}>` +
                    `${recordHtml(r)}</label></li>`;
            }).join("");
            if (found.length > COMMUNITY.maxResults) {
                html += `<li class="hint">Showing ${COMMUNITY.maxResults} of ${found.length} matches. ` +
                    `“Select all matches” includes them all.</li>`;
            }
        }
        q("#cm-results").innerHTML = html;
    }

    function renderSelected() {
        q("#cm-selected-count").textContent = selected.size ? `(${selected.size})` : "";
        q("#cm-selected").innerHTML = selected.size
            ? [...selected].map(([key, r]) =>
                `<li>${recordHtml(r)}` +
                `<button type="button" class="link-btn" data-remove-card="${esc(key)}" aria-label="Remove ${esc(r.cardName)}">Remove</button></li>`
            ).join("")
            : '<li class="hint">No existing cards selected.</li>';
    }

    /* ---------- Attachment (.txt / .json) ---------- */

    async function readAttachment(input) {
        const file = input.files[0];
        if (!file) return;
        const name = file.name.toLowerCase();
        const isJson = name.endsWith(".json") || file.type === "application/json";
        const isText = name.endsWith(".txt") || file.type === "text/plain";
        if (!isJson && !isText) {
            input.value = "";
            setStatus("Choose a .txt or .json file.", true);
            return;
        }

        let contents;
        try {
            contents = await file.text();
        } catch (error) {
            setStatus("The selected file could not be read.", true);
            return;
        }
        if (isJson) {
            try {
                JSON.parse(contents);
            } catch (error) {
                setStatus(`Invalid JSON file: ${esc(error.message)}`, true);
                return;
            }
        }
        q("#cm-data").value = contents;
        setStatus(`File ready: ${esc(file.name)}.`);
    }

    /* ---------- GitHub issue draft ---------- */

    function issueBody(item) {
        const lines = [
            item.details,
            "",
            "## Submission details",
            `- Type: ${TYPES[item.type]}`,
            `- Created: ${item.createdAt}`
        ];

        if (item.flaggedCards.length) {
            lines.push("", "## Flagged cards");
            item.flaggedCards.forEach((r) => {
                lines.push(`- ${r.cardName} (\`${r.cardId}\`) — deck “${r.deckName}”`);
            });
        }

        if (item.attachment) {
            const { filename, content } = item.attachment;
            const truncated = content.length > COMMUNITY.maxAttachment;
            lines.push("", `## Attachment: ${filename}`, "```");
            lines.push(truncated ? content.slice(0, COMMUNITY.maxAttachment) : content);
            lines.push("```");
            if (truncated) {
                lines.push(`_Truncated to ${COMMUNITY.maxAttachment} characters: drop the full file into this issue._`);
            }
        }
        return lines.join("\n");
    }

    function issueUrl(item) {
        const params = new URLSearchParams({
            title: `[${TYPES[item.type]}] ${item.title}`,
            body: issueBody(item)
        });
        return `${COMMUNITY.newIssueUrl}?${params}`;
    }

    function submit(event) {
        event.preventDefault();
        const content = q("#cm-data").value;
        const file = q("#cm-file").files[0];
        const item = {
            type: q("#cm-type").value,
            title: q("#cm-title").value.trim(),
            details: q("#cm-details").value.trim(),
            flaggedCards: [...selected.values()],
            attachment: content.trim() ? { filename: file?.name || "pasted-data", content } : null,
            createdAt: new Date().toISOString()
        };

        const url = issueUrl(item);
        window.open(url, "_blank", "noopener");
        /* The form is kept: the link below reopens the draft if the tab was blocked. */
        setStatus(
            `GitHub issue draft opened in a new tab: check it and press “Submit new issue” there to publish it. ` +
            `<a href="${esc(url)}" target="_blank" rel="noopener">Open the draft again</a>`
        );
    }

    /* ---------- Recent submissions & tickets ---------- */

    async function loadRecent() {
        const list = q("#cm-recent");
        const button = q("#cm-refresh");
        button.disabled = true;
        list.innerHTML = '<li class="hint">Loading…</li>';
        try {
            const response = await fetch(`${COMMUNITY.issuesApi}?state=open&per_page=${COMMUNITY.recentCount}`, {
                headers: { Accept: "application/vnd.github+json" }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data)) throw new Error("unexpected answer");

            const issues = data.filter((issue) => !issue.pull_request);
            list.innerHTML = issues.length
                ? issues.map((issue) =>
                    `<li><a href="${esc(issue.html_url)}" target="_blank" rel="noopener">${esc(issue.title || "Untitled")}</a>` +
                    ` <small>#${issue.number} · ${esc(new Date(issue.created_at).toLocaleDateString())}</small></li>`
                ).join("")
                : '<li class="hint">No open submissions or tickets.</li>';
        } catch (error) {
            list.innerHTML = `<li class="hint warn">Recent submissions could not be loaded (${esc(error.message)}).</li>`;
        } finally {
            button.disabled = false;
        }
    }

    /* ---------- Wiring ---------- */

    function setup(element) {
        root = element;
        q("#cm-type").innerHTML = Object.entries(TYPES)
            .map(([value, label]) => `<option value="${value}">${label}</option>`)
            .join("");

        q("#cm-search").addEventListener("input", renderResults);

        q("#cm-results").addEventListener("change", (event) => {
            const box = event.target.closest("input[data-card-key]");
            if (!box) return;
            const record = records().find((r) => keyOf(r) === box.dataset.cardKey);
            if (!record) return;
            if (box.checked) selected.set(box.dataset.cardKey, record);
            else selected.delete(box.dataset.cardKey);
            renderSelected();
        });

        q("#cm-select-all").addEventListener("click", () => {
            matches().forEach((r) => selected.set(keyOf(r), r));
            renderResults();
            renderSelected();
        });

        q("#cm-selected").addEventListener("click", (event) => {
            const button = event.target.closest("[data-remove-card]");
            if (!button) return;
            selected.delete(button.dataset.removeCard);
            renderResults();
            renderSelected();
        });

        q("#cm-file").addEventListener("change", (event) => readAttachment(event.target));

        const form = q("#cm-form");
        form.addEventListener("submit", submit);
        form.addEventListener("reset", () => {
            selected.clear();
            /* Inputs are cleared after the event: redraw on the next tick */
            setTimeout(() => {
                renderResults();
                renderSelected();
                setStatus("");
            });
        });

        q("#cm-refresh").addEventListener("click", loadRecent);

        renderResults();
        renderSelected();
    }

    function show() {
        /* Decks may have changed since the last visit */
        renderResults();
        if (!recentRequested) {
            recentRequested = true;
            loadRecent();
        }
    }

    QE.pages.register("community", { setup, show });
})();
