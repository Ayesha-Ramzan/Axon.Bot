const API = "/api";
let chatHistory = []; // sent with each request (server keeps no state)

// ── Settings modal & dark mode ──
function openSettings() {
    document.getElementById("settingsModal").classList.add("open");
}

function closeSettings() {
    document.getElementById("settingsModal").classList.remove("open");
}

function closeSettingsOnOverlay(event) {
    if (event.target.id === "settingsModal") {
        closeSettings();
    }
}

function toggleDarkMode() {
    const isDark = document.getElementById("darkModeToggle").checked;
    document.body.classList.toggle("dark-mode", isDark);
    localStorage.setItem("darkMode", isDark);
}

// Load saved dark mode preference on page load
document.addEventListener("DOMContentLoaded", () => {
    const savedDarkMode = localStorage.getItem("darkMode") === "true";
    document.getElementById("darkModeToggle").checked = savedDarkMode;
    document.body.classList.toggle("dark-mode", savedDarkMode);
});

// ── Chat ──
const chatBox = document.getElementById("chat-box");
const inputEl = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const chatList = document.getElementById("chat-list");

marked.setOptions({ breaks: true, gfm: true });
let firstMessage = true;
// Markdown to HTML, with any scripts removed
const render = (text) => DOMPurify.sanitize(marked.parse(text));

function getTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function esc(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const botAvatarSVG = `<svg viewBox="0 0 15 15" fill="none">
    <circle cx="7.5" cy="7.5" r="6" stroke="#fff" stroke-width="1.3"/>
    <path d="M7.5 3.8L8.5 6.6L11.2 7.5L8.5 8.4L7.5 11.2L6.5 8.4L3.8 7.5L6.5 6.6Z" fill="#fff"/>
</svg>`;

function addMessage(text, sender, images = []) {
    if (firstMessage) {
        const w = document.getElementById("welcome-state");
        if (w) w.remove();
        firstMessage = false;
    }

    const row = document.createElement("div");
    row.classList.add("message-row", sender);

    const avatarHtml = sender === "bot" ? `<div class="row-avatar">${botAvatarSVG}</div>` : "";
    const checkHtml =
        sender === "user"
            ? `<span class="msg-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg></span>`
            : "";
    const imgsHtml = images.length
        ? `<div class="msg-images">${images.map((i) => `<img src="${i.url}" alt="" onclick="viewImage(this.src)" onload="chatBox.scrollTop = chatBox.scrollHeight">${i.download ? `<a class="img-dl" href="${i.url}" target="_blank" download>Download ⤓</a>` : ""}`).join("")}</div>`
        : "";
    const content = imgsHtml + (sender === "bot" ? render(text) : esc(text));

    row.innerHTML = `
        ${avatarHtml}
        <div class="msg-col">
            <div class="message">${content}</div>
            <div class="msg-meta">
                <span class="msg-time">${getTime()}</span>
                ${checkHtml}
            </div>
        </div>`;

    chatBox.appendChild(row);
    chatBox.scrollTop = chatBox.scrollHeight;
    const msgEl = row.querySelector(".message");

    const preview = chatList.querySelector(".chat-item.active .chat-item-preview");
    if (!text && images.length) text = "📷 Image";
    if (preview) preview.textContent = text.slice(0, 36) + (text.length > 36 ? "…" : "");
    return msgEl;
}

function showTyping() {
    const row = document.createElement("div");
    row.classList.add("typing-row");
    row.id = "typing-indicator";
    row.innerHTML = `
        <div class="row-avatar">${botAvatarSVG}</div>
        <div class="typing-bubble">
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        </div>`;
    chatBox.appendChild(row);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function hideTyping() {
    const t = document.getElementById("typing-indicator");
    if (t) t.remove();
}

async function sendMessage() {
    let message = inputEl.value.trim();
    const imgs = pendingImages.slice();
    if (!message && !imgs.length) return;

    addMessage(message, "user", imgs);
    bumpCount();
    clearAttachments();
    closeEmoji();
    inputEl.value = "";
    inputEl.style.height = "auto";
    sendBtn.classList.remove("active");
    showTyping();

    const images = [];
    for (const im of imgs)
        images.push(im.data || (await shrinkImage(await fetch(im.url).then((r) => r.blob()))));

    try {
        const res = await fetch(API + "/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, images, history: chatHistory }),
        });
        const userTurn = (message || "") + (images.length ? ` [sent ${images.length} image(s)]` : "");

        if ((res.headers.get("content-type") || "").includes("application/json")) {
            const data = await res.json();
            hideTyping();
            const reply = data.reply || "⚠️ " + (data.error || "No reply");
            addMessage(reply, "bot", data.image ? [{ url: data.image, download: true }] : []);
            if (res.ok)
                chatHistory.push(
                    { role: "user", content: userTurn },
                    { role: "assistant", content: data.image ? "[generated an image]" : reply },
                );
            return;
        }

        // Streamed text reply: show words as they arrive
        const reader = res.body.getReader(),
            dec = new TextDecoder();
        let full = "",
            el = null;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            full += dec.decode(value, { stream: true });
            if (!el) {
                hideTyping();
                el = addMessage(full, "bot");
            } else {
                el.innerHTML = render(full);
                chatBox.scrollTop = chatBox.scrollHeight;
            }
        }
        if (!el) {
            hideTyping();
            addMessage(full || "No reply", "bot");
        }
        chatHistory.push({ role: "user", content: userTurn }, { role: "assistant", content: full });
    } catch (e) {
        hideTyping();
        addMessage("Could not connect to server. Please try again.", "bot");
    }
}

function fillSuggestion(text) {
    inputEl.value = text;
    inputEl.focus();
    sendBtn.classList.add("active");
}

const cloneTemplate = (id) => document.getElementById(id).content.cloneNode(true);

function showWelcome() {
    chatBox.replaceChildren(cloneTemplate("welcome-template"));
    firstMessage = true;
}

function addChatItem() {
    document.querySelectorAll(".chat-item").forEach((i) => i.classList.remove("active"));
    chatList.prepend(cloneTemplate("chat-item-template"));
}

function newChat() {
    chatHistory = [];
    showWelcome();
    addChatItem();
}

function selectChat(el) {
    document.querySelectorAll(".chat-item").forEach((i) => i.classList.remove("active"));
    el.classList.add("active");
}

inputEl.addEventListener("input", () => {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + "px";
    sendBtn.classList.toggle("active", inputEl.value.trim().length > 0 || pendingImages.length > 0);
});

inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && getSetting("enterSend", true)) {
        e.preventDefault();
        sendMessage();
    }
});

// ── Generic modals & toast ──
function openModal(id) {
    document.getElementById(id).classList.add("open");
}

function closeModal(id) {
    document.getElementById(id).classList.remove("open");
}

function toast(msg) {
    const t = document.getElementById("axToast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), 2200);
}

function goHome() {
    document.querySelector(".sidebar").classList.remove("mobile-open");
    inputEl.focus();
}

function toggleSidebar() {
    document.querySelector(".sidebar").classList.toggle("mobile-open");
}

// ── Settings ──
function getSetting(k, def) {
    const v = localStorage.getItem("ax_" + k);
    return v === null ? def : JSON.parse(v);
}

function saveSetting(k, v) {
    localStorage.setItem("ax_" + k, JSON.stringify(v));
}

function setFontSize(v) {
    saveSetting("fontSize", v);
    applySettings();
}

function applySettings() {
    document.body.classList.remove("font-small", "font-large");
    const fs = getSetting("fontSize", "medium");
    if (fs !== "medium") document.body.classList.add("font-" + fs);
    document.body.classList.toggle("no-sugg", !getSetting("suggestions", true));
    document.getElementById("fontSizeSel").value = fs;
    document.getElementById("enterSendToggle").checked = getSetting("enterSend", true);
    document.getElementById("suggToggle").checked = getSetting("suggestions", true);
}

function resetAll() {
    Object.keys(localStorage)
        .filter((k) => k.startsWith("ax_") || k === "darkMode")
        .forEach((k) => localStorage.removeItem(k));
    document.getElementById("darkModeToggle").checked = false;
    document.body.classList.remove("dark-mode");
    applySettings();
    loadProfile();
    toast("Everything reset");
}

// ── Profile ──
function getProfile() {
    return getSetting("profile", {
        name: "",
        user: "",
        email: "",
        bio: "",
        level: "Beginner",
        avatar: "",
        count: 0,
    });
}

function paintAvatar(el, p) {
    if (p.avatar) {
        el.style.backgroundImage = `url(${p.avatar})`;
        el.textContent = "";
    } else {
        el.style.backgroundImage = "";
        el.textContent = (p.name || "U").trim().charAt(0).toUpperCase();
    }
}

function loadProfile() {
    const p = getProfile();
    document.getElementById("sideName").textContent = p.name || "User";
    paintAvatar(document.getElementById("sideAvatar"), p);
    paintAvatar(document.getElementById("profAvatar"), p);
    pfName.value = p.name;
    pfUser.value = p.user;
    pfEmail.value = p.email;
    pfBio.value = p.bio;
    pfLevel.value = p.level;
    pfCount.textContent = p.count || 0;
}

function openProfile() {
    loadProfile();
    openModal("profileModal");
}

function saveProfile() {
    const p = getProfile();
    Object.assign(p, {
        name: pfName.value.trim(),
        user: pfUser.value.trim(),
        email: pfEmail.value.trim(),
        bio: pfBio.value.trim(),
        level: pfLevel.value,
    });
    saveSetting("profile", p);
    loadProfile();
    closeModal("profileModal");
    toast("Profile saved");
}

function setAvatar(file) {
    if (!file) return;
    const img = new Image(),
        r = new FileReader();
    r.onload = (e) => {
        img.src = e.target.result;
    };
    img.onload = () => {
        // shrink so it fits in localStorage
        const c = document.createElement("canvas"),
            sz = 160;
        c.width = c.height = sz;
        const m = Math.min(img.width, img.height);
        c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, sz, sz);
        const p = getProfile();
        p.avatar = c.toDataURL("image/jpeg", 0.85);
        saveSetting("profile", p);
        loadProfile();
    };
    r.readAsDataURL(file);
}

function bumpCount() {
    const p = getProfile();
    p.count = (p.count || 0) + 1;
    saveSetting("profile", p);
}

// ── Image attachments ──
let pendingImages = [];
function handleImages(files) {
    [...files].forEach((f) => {
        if (!f.type.startsWith("image/")) return;
        const item = { name: f.name, url: URL.createObjectURL(f), data: null };
        pendingImages.push(item);
        shrinkImage(f).then((d) => {
            item.data = d;
        });
    });
    document.getElementById("imgInput").value = "";
    renderAttachments();
    sendBtn.classList.add("active");
}

function renderAttachments() {
    const box = document.getElementById("attachPreview");
    box.innerHTML = pendingImages
        .map(
            (im, i) =>
                `<div class="attach-thumb"><img src="${im.url}" alt=""><button onclick="removeAttachment(${i})">✕</button></div>`,
        )
        .join("");
    box.classList.toggle("show", pendingImages.length > 0);
}

function removeAttachment(i) {
    pendingImages.splice(i, 1);
    renderAttachments();
    sendBtn.classList.toggle("active", pendingImages.length > 0 || inputEl.value.trim().length > 0);
}
// Resize to max 1024px JPEG so uploads stay small
function shrinkImage(file) {
    return new Promise((res) => {
        const img = new Image();
        img.onload = () => {
            const max = 1024,
                k = Math.min(1, max / Math.max(img.width, img.height));
            const c = document.createElement("canvas");
            c.width = Math.round(img.width * k);
            c.height = Math.round(img.height * k);
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            res(c.toDataURL("image/jpeg", 0.85));
        };
        img.src = URL.createObjectURL(file);
    });
}

function clearAttachments() {
    pendingImages = [];
    renderAttachments();
}

function viewImage(src) {
    const v = document.createElement("div");
    v.className = "img-viewer";
    v.innerHTML = `<img src="${src}" alt="">`;
    v.onclick = () => v.remove();
    document.body.appendChild(v);
}

// ── Emoji picker ──
const EMOJIS =
    "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😛 😜 🤪 😎 🤓 🧐 🤔 🤨 😐 😶 🙄 😏 😴 😌 😔 😢 😭 😤 😠 😡 🤯 😳 🥺 😱 😨 🤗 🤭 🤫 😬 🥳 🤩 😇 👍 👎 👌 ✌️ 🤞 👏 🙌 🙏 💪 👋 🤝 ✍️ 👀 🧠 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💯 🔥 ✨ ⭐ 🌟 ⚡ 💡 🎉 🎊 🎯 🚀 💻 🖥️ ⌨️ 🐍 🐛 🔧 ⚙️ 📌 📎 📝 📚 📖 ✅ ❌ ⚠️ ❓ ❗ 💬 💭 ☕ 🍕 🎵 🌈 ☀️ 🌙".split(
        " ",
    );
function toggleEmoji(e) {
    e.stopPropagation();
    const p = document.getElementById("emojiPicker");
    if (!p.children.length) p.innerHTML = EMOJIS.map((x) => `<span>${x}</span>`).join("");
    p.classList.toggle("open");
    if (p.classList.contains("open")) {
        const r = document.getElementById("emojiBtn").getBoundingClientRect();
        p.style.bottom = window.innerHeight - r.top + 8 + "px";
        p.style.right = Math.max(8, window.innerWidth - r.right) + "px";
    }
}

function closeEmoji() {
    document.getElementById("emojiPicker").classList.remove("open");
}
document.getElementById("emojiPicker").addEventListener("click", (e) => {
    if (e.target.tagName !== "SPAN") return;
    const s = inputEl.selectionStart ?? inputEl.value.length,
        en = inputEl.selectionEnd ?? s;
    inputEl.value = inputEl.value.slice(0, s) + e.target.textContent + inputEl.value.slice(en);
    const pos = s + e.target.textContent.length;
    inputEl.focus();
    inputEl.setSelectionRange(pos, pos);
    inputEl.dispatchEvent(new Event("input"));
});
document.addEventListener("click", closeEmoji);
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        closeEmoji();
        document.querySelectorAll(".settings-modal-overlay.open").forEach((m) => m.classList.remove("open"));
    }
});

// ── Start ──
applySettings();
loadProfile();
showWelcome();
addChatItem();
