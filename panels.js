/*
    Rotates the pictures in the three panels on the front page.

    All pictures of a panel lie on top of each other, and only the one with
    the class "is-visible" is shown. The fade itself is in styles/mainpage.css.
    The panels take turns, so only one picture changes at a time.
*/

const SECONDS_BETWEEN_CHANGES = 3;

const panels = document.querySelectorAll(".panel");
const pauseButton = document.getElementById("pause-button");

let nextPanel = 0;
let timer = null;

function showNextPicture(panel) {
    const pictures = [...panel.querySelectorAll("img")];
    const current = pictures.findIndex(picture => picture.classList.contains("is-visible"));
    const next = (current + 1) % pictures.length; // goes back to 0 after the last one

    pictures[current].classList.remove("is-visible");
    pictures[next].classList.add("is-visible");
}

function changeOnePanel() {
    showNextPicture(panels[nextPanel]);
    nextPanel = (nextPanel + 1) % panels.length;
}

function start() {
    timer = setInterval(changeOnePanel, SECONDS_BETWEEN_CHANGES * 1000);
    pauseButton.textContent = "Pause pictures";
}

function stop() {
    clearInterval(timer);
    timer = null;
    pauseButton.textContent = "Play pictures";
}

pauseButton.addEventListener("click", () => {
    if (timer) {
        stop();
    } else {
        start();
    }
});

// Some people turn off animations on their computer. For them, begin paused.
if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    stop();
} else {
    start();
}
