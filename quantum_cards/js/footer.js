/*
 * footer.js — site footer (structure taken from site2): about, explore,
 * project links, legal and the version of the verified data.
 *
 * The app fills the whole window, so the footer is not a fixed band that
 * would shrink the graph: it is appended at the end of the scrolling pane
 * on the Browse tab and on the pages (Submissions, Help, References).
 * Its Explore links are #hash links handled by js/router.js.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc } = QE.utils;
    const { COMMUNITY, DEFAULT_DATA_URL, REPOSITORY_URL } = QE.config;
    const state = QE.state;

    let footer = null;

    function element() {
        if (footer) return footer;
        footer = $("#tpl-footer").content.firstElementChild.cloneNode(true);
        $("[data-footer=repo]", footer).href = REPOSITORY_URL;
        $("[data-footer=license]", footer).href = `${REPOSITORY_URL}/blob/main/LICENSE`;
        $("[data-footer=data]", footer).href = DEFAULT_DATA_URL;
        $("[data-footer=issue]", footer).href = COMMUNITY.newIssueUrl;
        $("[data-footer=year]", footer).textContent = new Date().getFullYear();
        return footer;
    }

    /* Version of the verified collection, from its metadata */
    function updateData() {
        const official = state.official.decks[0];
        const info = $("[data-footer=version]", footer);
        if (state.officialStatus !== "ready") {
            info.textContent = state.officialStatus === "loading" ? "Loading the verified collection…" : "Verified collection unavailable.";
            return;
        }
        const generated = official.metadata?.generated;
        info.innerHTML = `Verified collection: <b>${official.algorithms.length}</b> cards` +
            (generated ? ` · generated ${esc(generated)}` : "");
    }

    /* Called by app.js after the pane is rendered */
    function attach(pane) {
        const el = element();
        updateData();
        if (pane.lastElementChild !== el) pane.append(el);
    }

    QE.footer = Object.freeze({ attach });
})();
