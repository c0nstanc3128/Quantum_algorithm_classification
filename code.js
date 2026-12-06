(() => {
    const pages = Array.from(
        document.querySelectorAll("main > section[id], main > aside[id]")
    );
    const menuToggle = document.getElementById("menu-toggle");
    const navigation = document.getElementById("site-navigation");
    const addCardButton = document.getElementById("add-card-button");
    const introPage = document.getElementById("intro");

    function showPage() {
        const pageId = window.location.hash.slice(1);
        const activePage = pages.find((page) => page.id === pageId) || introPage;

        pages.forEach((page) => {
            page.hidden = page !== activePage;
        });
    }

    function setMenuOpen(isOpen) {
        navigation.hidden = !isOpen;
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute(
            "aria-label",
            isOpen ? "Close navigation menu" : "Open navigation menu"
        );
    }

    menuToggle.addEventListener("click", () => {
        setMenuOpen(menuToggle.getAttribute("aria-expanded") !== "true");
    });

    navigation.addEventListener("click", (event) => {
        if (event.target.closest("a")) {
            setMenuOpen(false);
        }
    });

    document.addEventListener("click", (event) => {
        if (
            !navigation.hidden &&
            !navigation.contains(event.target) &&
            !menuToggle.contains(event.target)
        ) {
            setMenuOpen(false);
        }
    });

    addCardButton.addEventListener("click", () => {
        window.location.hash = "add";
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            setMenuOpen(false);
        }
    });

    window.addEventListener("hashchange", () => {
        showPage();
        setMenuOpen(false);
    });
    showPage();
})();