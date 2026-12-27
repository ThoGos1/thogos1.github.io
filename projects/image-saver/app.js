/*
    Takes images that are pasted, dropped or chosen, and downloads them as PNG or JPG.
    Everything happens in the browser. Nothing is uploaded.
*/

const $ = id => document.getElementById(id);
const drop = $("drop"), list = $("images"), images = [];

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
$("shortcut").textContent = isMac ? "⌘ V" : "Ctrl V";

function say(text, isError = false) {
    $("message").textContent = text;
    $("message").classList.toggle("error", isError);
}


// ---------- Finding the images in what was pasted or dropped ----------

const isImage = file => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|svg|avif|tiff?|heic)$/i.test(file.name || "");

// Some apps, OneNote among them, can put a piece of web page on the clipboard with the image inside it
function addressesIn(html) {
    const page = new DOMParser().parseFromString(html, "text/html");
    return [...page.querySelectorAll("img")].map(img => img.getAttribute("src")).filter(Boolean);
}

async function fetchImage(address) {
    if (!/^(data:image\/|blob:|https?:)/i.test(address)) {
        throw new Error("not reachable");
    }
    const response = await fetch(address);
    const blob = await response.blob();
    if (!response.ok || !blob.type.startsWith("image/")) {
        throw new Error("not an image");
    }
    return blob;
}

// A screenshot or an image copied in the browser is "Clipboard". Apps such as OneNote and Word usually add
// formatted text to the image they copy, but not the web address of an image. The browser doesn't tell which app it was.
function pastedFrom(html, hasRichText) {
    const fromWeb = addressesIn(html).some(address => /^https?:/i.test(address));
    const office = /urn:schemas-microsoft-com|content="?(Microsoft|OneNote)/i.test(html);
    return office || ((html || hasRichText) && !fromWeb) ? "Copied from app" : "Clipboard";
}

// Browsers turn a copied WebP image into PNG, but its address can still tell what it was
const wasWebp = addresses => addresses.length === 1 && /^data:image\/webp|\.webp(\?|#|$)/i.test(addresses[0]);

// The files have to be read from the event right away: the browser empties it afterwards
function readTransfer(data, dropped) {
    const files = [...data.files].filter(isImage);
    const html = data.getData("text/html");
    const link = data.getData("text/uri-list").split(/\r?\n/).find(line => line && !line.startsWith("#"));
    const addresses = addressesIn(html);
    if (!addresses.length && link) {
        addresses.push(link);
    }
    const from = dropped ? "Drag-and-drop" : pastedFrom(html, data.types.includes("text/rtf"));
    return { files, addresses, hadFiles: data.files.length > 0, from };
}

async function take({ files, addresses, hadFiles, from }) {
    const webp = wasWebp(addresses);
    if (files.length) {
        return addAll(files, from, webp);
    }
    if (!addresses.length) {
        return say(hadFiles ? "That file is not an image." : "There is no image there. Copy the image itself and try again.", true);
    }
    const found = await Promise.allSettled(addresses.map(fetchImage));
    const blobs = found.filter(f => f.status === "fulfilled").map(f => f.value);
    if (blobs.length) {
        return addAll(blobs, from, webp, addresses.length - blobs.length);
    }
    say("The browser could not get that image. Right-click it, choose “Copy image”, and paste it here.", true);
}


// ---------- The list of images ----------

function timeName() {
    const now = new Date(), two = n => String(n).padStart(2, "0");
    return `image ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
}

function nameFor(blob) {
    const own = (blob.name || "").replace(/\.[^.]+$/, "");
    const base = own && own !== "image" ? own : timeName(); // browsers call every pasted image "image.png"
    let name = base;
    for (let n = 2; images.some(image => image.name.value === name); n++) {
        name = `${base} (${n})`;
    }
    return name;
}

async function addAll(blobs, from, webp, failed = 0) {
    let added = 0;
    for (const blob of blobs) {
        const url = URL.createObjectURL(blob);
        const picture = new Image();
        picture.src = url;
        try {
            await picture.decode();
            show(blob, url, picture, webp || blob.type === "image/webp" ? [from, "WebP"] : [from]);
            added++;
        } catch {
            URL.revokeObjectURL(url);
            failed++;
        }
    }
    const count = n => `${n} image${n === 1 ? "" : "s"}`;
    say([added && `Added ${count(added)}.`, failed && `${count(failed)} could not be opened by this browser.`].filter(Boolean).join(" "), failed > 0);
}

function button(text, action, className = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.className = className;
    b.onclick = action;
    return b;
}

const COLORS = { "Clipboard": "yellow", "Copied from app": "green", "Drag-and-drop": "blue", "Chosen file": "blue", "WebP": "teal" };

function tag(text) {
    const t = document.createElement("span");
    t.className = `tag ${COLORS[text]}`;
    t.textContent = text;
    return t;
}

function show(blob, url, picture, tags) {
    const row = document.createElement("article"), side = document.createElement("div");
    const name = document.createElement("input"), about = document.createElement("p"), buttons = document.createElement("div"), labels = document.createElement("div");
    const image = { blob, url, picture, row, name };

    row.className = "image";
    picture.alt = "";
    name.value = nameFor(blob);
    name.setAttribute("aria-label", "File name");
    name.spellcheck = false;
    about.textContent = `${picture.naturalWidth || "?"} × ${picture.naturalHeight || "?"} pixels`;
    buttons.className = "buttons";
    buttons.append(button("Download", () => download([image]), "main"), button("Remove", () => remove(image)));
    labels.className = "tags";
    labels.append(...tags.map(tag));
    side.append(labels, name, about, buttons);
    row.append(picture, side);

    images.unshift(image);
    list.prepend(row); // the newest is at the top
    update();
}

function remove(image) {
    URL.revokeObjectURL(image.url);
    image.row.remove();
    images.splice(images.indexOf(image), 1);
    say("");
    update();
}

function update() {
    $("toolbar").hidden = !images.length;
    $("all").hidden = images.length < 2;
}


// ---------- Downloading ----------

const format = () => document.querySelector("[name=format]:checked").value;

function convert({ blob, picture }, type) {
    if (blob.type === type) {
        return blob; // already right: keep it exactly as it is
    }
    const canvas = document.createElement("canvas");
    canvas.width = picture.naturalWidth || 1000; // an SVG may not have a size
    canvas.height = picture.naturalHeight || 1000;
    const context = canvas.getContext("2d");
    if (type === "image/jpeg") { // JPG can't be transparent
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return new Promise((done, fail) => canvas.toBlob(result => result ? done(result) : fail(new Error("too large")), type, 0.95));
}

async function download(chosen) {
    const extension = format(), type = extension === "jpg" ? "image/jpeg" : "image/png";
    let failed = 0;
    for (const image of chosen) {
        try {
            const url = URL.createObjectURL(await convert(image, type));
            const link = document.createElement("a");
            link.href = url;
            link.download = `${image.name.value.trim().replace(/[\\/:*?"<>|]/g, "-") || "image"}.${extension}`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            if (chosen.length > 1) {
                await new Promise(done => setTimeout(done, 250)); // browsers drop downloads that come all at once
            }
        } catch {
            failed++;
        }
    }
    say(failed ? "An image could not be converted. It may be too large for this browser." : "", failed > 0);
}


// ---------- Paste, drop and buttons ----------

addEventListener("paste", event => {
    const found = readTransfer(event.clipboardData, false);
    if (event.target.matches?.("input") && !found.files.length && !found.addresses.length) {
        return; // text for a file name
    }
    event.preventDefault();
    take(found);
});

$("paste").onclick = async () => {
    try {
        const blobs = [];
        let html = "";
        for (const item of await navigator.clipboard.read()) {
            const type = item.types.find(t => t.startsWith("image/"));
            if (type) {
                blobs.push(await item.getType(type));
            }
            if (item.types.includes("text/html")) {
                html += await (await item.getType("text/html")).text();
            }
        }
        await take({ files: blobs, addresses: addressesIn(html), from: pastedFrom(html, false) });
    } catch {
        say(`The browser did not allow that. Press ${$("shortcut").textContent} instead.`, true);
    }
};

$("choose").onclick = () => $("files").click();
$("files").onchange = () => {
    take({ files: [...$("files").files].filter(isImage), addresses: [], hadFiles: true, from: "Chosen file" });
    $("files").value = "";
};

// Images can be dropped anywhere on the page
addEventListener("dragover", event => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    drop.classList.add("over");
});
addEventListener("dragleave", event => {
    if (!event.relatedTarget) {
        drop.classList.remove("over");
    }
});
addEventListener("drop", event => {
    event.preventDefault();
    drop.classList.remove("over");
    take(readTransfer(event.dataTransfer, true));
});

$("all").onclick = () => download([...images].reverse());
$("clear").onclick = () => [...images].forEach(remove);
