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

    addCardButton.addEventListener("click", () => {
        window.location.hash = "add";
    });

    window.addEventListener("hashchange", showPage);
    showPage();
})();

(() => {
    function loadScript(source) {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = source;
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Unable to load ${source}`));
            document.head.append(script);
        });
    }

    loadScript("links.js")
        .then(() => loadScript("graph.js"))
        .then(() => loadScript("submissions.js"))
        .then(() => loadScript("card.js"))
        .then(() => window.QuantumCards.init())
        .catch((error) => {
            console.error(error);
            const message = document.createElement("p");
            message.setAttribute("role", "alert");
            message.textContent = `The collection could not start: ${error.message}`;
            document.querySelector("main").prepend(message);
        });
})();