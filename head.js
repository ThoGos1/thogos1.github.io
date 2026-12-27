/*
    Loads the shared header and footer into every page,
    so they only have to be edited in one place.

    NOTE: fetch() does not work when a page is opened by double-clicking the file.
    Use a local server instead (see README.md).
*/

async function loadPart(elementId, file) {
    const response = await fetch(file);
    document.getElementById(elementId).innerHTML = await response.text();
}

// Underlines the menu link for the page we are on.
// Each page says which one it is, e.g. <body data-page="projects">
function markCurrentPage() {
    const page = document.body.dataset.page;
    const link = document.querySelector(`[data-nav="${page}"]`);

    if (link) {
        link.classList.add("is-current");
    }
}

// Shows / instead of /index.html, and /projects/ instead of /projects/index.html
function shortenAddress() {
    const short = location.pathname.replace(/\/index\.html$/, "/");

    if (location.protocol !== "file:" && short !== location.pathname) {
        history.replaceState(null, "", short + location.search + location.hash);
    }
}

shortenAddress();
loadPart("header", "/header.html").then(markCurrentPage);
loadPart("footer", "/footer.html");
