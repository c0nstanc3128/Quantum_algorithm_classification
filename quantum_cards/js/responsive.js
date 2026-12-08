/*
 * responsive.js — screen-size dependent behaviour:
 * filters drawer, inspector bottom sheet and header menu.
 * Breakpoints must match css/responsive.css.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;
    const state = QE.state;

    const compactQuery = window.matchMedia("(max-width: 899px)");
    const wideQuery = window.matchMedia("(min-width: 1280px)");

    /* Phone / tablet portrait: header menu + bottom sheet */
    const isCompact = () => compactQuery.matches;
    /* Desktop: filters are a docked column instead of a drawer */
    const isWide = () => wideQuery.matches;

    /* ---------- Filters panel (docked column or drawer) ---------- */

    function setFiltersOpen(open) {
        state.filtersOpen = open;
        const drawer = open && !isWide();
        $("#fp").classList.toggle("open", open);
        document.body.classList.toggle("filters-open", drawer);
        $("#fbtn").setAttribute("aria-expanded", String(open));
        if (drawer) $("#fp .fp-close").focus({ preventScroll: true });
    }

    const toggleFilters = () => setFiltersOpen(!state.filtersOpen);

    /* ---------- Inspector bottom sheet (compact only) ---------- */

    function setSheetOpen(open) {
        state.sheetOpen = open;
        QE.app.updateInspector();
    }

    /* ---------- Header menu (compact only) ---------- */

    function setMenuOpen(open) {
        $("header").classList.toggle("menu-open", open);
        $("#menu-toggle").setAttribute("aria-expanded", String(open));
    }

    function bind() {
        setFiltersOpen(isWide());

        $("#menu-toggle").addEventListener("click", () => {
            setMenuOpen(!$("header").classList.contains("menu-open"));
        });

        wideQuery.addEventListener("change", () => setFiltersOpen(isWide()));
        compactQuery.addEventListener("change", () => {
            state.sheetOpen = false;
            setMenuOpen(false);
            QE.app.render();
        });

        /* Escape closes the top-most overlay */
        document.addEventListener("keydown", (e) => {
            if (e.key !== "Escape" || QE.dialog.isOpen()) return;
            if (state.filtersOpen && !isWide()) setFiltersOpen(false);
            else if (state.sheetOpen && isCompact()) setSheetOpen(false);
            else setMenuOpen(false);
        });

        QE.actions.register({
            "filters-close": () => setFiltersOpen(false),
            "sheet-close": () => setSheetOpen(false)
        });
    }

    QE.responsive = Object.freeze({
        isCompact,
        isWide,
        setFiltersOpen,
        toggleFilters,
        setSheetOpen,
        setMenuOpen,
        bind
    });
})();
