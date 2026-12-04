
const $ = id => document.getElementById(id);

let settings = null;
let busy = false;

// API connection

async function api(url, options = {}) {
    const response = await fetch(url, {
        cache: "no-store",
        ...options,
        headers: {
            ...(options.body instanceof FormData
                ? {}
                : {"Content-Type": "application/json"}),
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        const error = new Error(
            data.message || "Request failed"
        );
        error.status = response.status;
        throw error;
    }

    return data;
}

// Authentication

function showLogin() {
    settings = null;
    $("loginSection").hidden = false;
    $("dashboard").hidden = true;

    $("adminReplyInput").value = "";
    $("adminAttachment").value = "";
    $("adminFileSelection").hidden = true;
    $("adminFileName").textContent = "";
    $("adminUploadStatus").textContent = "";

    $("password").value = "";
    $("gameList").replaceChildren();
    $("settingsForm").reset();
    $("saveSettings").disabled = true;
    closeNewGame();
}

async function showDashboard() {
    $("loginSection").hidden = true;
    $("dashboard").hidden = false;
    $("password").value = "";
    $("loginStatus").textContent = "";

    openSection("gameSection");
    await loadSettings();
}

async function checkSession() {
    try {
        const data = await api("/api/admin/session");

        if (data.authenticated) {
            await showDashboard();
        } else {
            showLogin();
        }
    } catch (error) {
        showLogin();
        $("loginStatus").textContent =
            "Unable to connect to server.";
    }
}

$("loginForm").onsubmit = async e => {
    e.preventDefault();

    $("loginButton").disabled = true;
    $("loginButton").textContent = "Signing in...";

    try {
        await api("/api/admin/login", {
            method: "POST",
            body: JSON.stringify({
                username: $("username").value.trim(),
                password: $("password").value
            })
        });

        await showDashboard();

    } catch (error) {
        $("loginStatus").textContent = error.message;
    } finally {
        $("loginButton").disabled = false;
        $("loginButton").textContent = "Sign In";
    }
};

$("logoutButton").onclick = async () => {
    if (busy) return;

    try {
        await api("/api/admin/logout", {
            method: "POST"
        });

        showLogin();
        $("loginForm").reset();

    } catch (error) {
        if (error.status === 401) {
            showLogin();
        } else {
            showNotification(error.message, "error");
        }
    }
};

// Navigation

function openSection(id) {
    document.querySelectorAll(".settings-section")
        .forEach(section => {
            section.hidden = section.id !== id;
        });

    document.querySelectorAll("[data-section]")
        .forEach(button => {
            const active = button.dataset.section === id;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", active);
        });
}

document.querySelectorAll("[data-section]")
    .forEach(button => {
        button.onclick = () =>
            openSection(button.dataset.section);
    });

// Status and loading controls

function setStatus(message, type = "") {
    $("settingsStatus").textContent = message;
    $("settingsStatus").className = type;
}

function handleError(error) {
    if (error.status === 401) {
        showLogin();
        $("loginStatus").textContent =
            "Session expired. Please sign in again.";
    } else {
        setStatus(error.message, "error");
    }
}

function setBusy(value) {
    busy = value;

    $("saveSettings").disabled = value || !settings;
    $("reloadSettings").disabled = value;
    $("addGame").disabled = value || !settings;
    $("confirmAddGame").disabled = value;
    $("cancelAddGame").disabled = value;
    $("logoutButton").disabled = value;

    document.querySelectorAll("#gameList input, #gameList button")
        .forEach(element => {
            element.disabled = value;
        });

    if (!value) {
        document.querySelectorAll("[data-boundary='true']")
            .forEach(button => {
                button.disabled = true;
            });
    }
}

// Dashboard statistics

function updateStatistics() {
    if (!settings) return;

    $("totalGames").textContent =
        settings.games.length;

    $("activeGames").textContent =
        settings.games.filter(game => game.enabled).length;

    $("socialCount").textContent =
        Object.values(settings.social)
            .filter(value => value.trim()).length + "/3";

    $("supportStatus").textContent =
        settings.support.enabled ? "Enabled" : "Disabled";
}

// Homepage management

function updateWinnerRows() {
    const count = Number($("winnerCount").value);

    for (let i = 1; i <= 4; i++) {
        $("winnerRow" + i).hidden = i > count;
    }
}

$("winnerCount").addEventListener(
    "change", updateWinnerRows
);

function renderHomepageSettings() {
    const homepage = settings.homepage || {};

    $("fortuneWheelEnabled").checked =
        homepage.fortuneWheelEnabled ?? true;

    $("slotMachineEnabled").checked =
        homepage.slotMachineEnabled ?? true;

    $("winnersEnabled").checked =
        homepage.winnersEnabled ?? false;

    $("winnerCount").value =
        homepage.winnerCount || 3;

    $("winnerHeading").value =
        homepage.winnerHeading || "Yesterday's Top Winners";

    $("fireworksEnabled").checked =
        homepage.fireworksEnabled ?? true;

    $("fireworksDuration").value =
        homepage.fireworksDuration || 6;

    for (let i = 1; i <= 4; i++) {
        const winner = (homepage.winners || [])[i - 1];

        $("winnerName" + i).value =
            winner ? winner.name : "";

        $("winnerAmount" + i).value =
            winner ? winner.amount.toFixed(2) : "";
    }

    updateWinnerRows();
}

function collectHomepageSettings() {
    const count = Number($("winnerCount").value);
    const winners = [];

    for (let i = 1; i <= count; i++) {
        const name = $("winnerName" + i).value.trim();
        const amount = $("winnerAmount" + i).value.trim();

        if (!name && !amount) continue;

        winners.push({
            name,
            amount: Number(amount)
        });
    }

    return {
        fortuneWheelEnabled:
            $("fortuneWheelEnabled").checked,
        slotMachineEnabled:
            $("slotMachineEnabled").checked,
        winnersEnabled:
            $("winnersEnabled").checked,
        winnerCount: count,
        winnerHeading:
            $("winnerHeading").value.trim(),
        fireworksEnabled:
            $("fireworksEnabled").checked,
        fireworksDuration:
            Number($("fireworksDuration").value),
        winners
    };
}

// Preserve unsaved form changes

function collectSettings() {
    if (!settings) return;

    settings.games = settings.games.map(game => ({
        ...game,
        name: $(game.id + "-name").value.trim(),
        player: $(game.id + "-player").value.trim(),
        agent: $(game.id + "-agent").value.trim(),
        enabled: $(game.id + "-enabled").checked
    }));

    settings.social = {
        facebook: $("facebook").value.trim(),
        telegram: $("telegram").value.trim(),
        whatsapp: $("whatsapp").value.trim()
    };

    settings.support = {
        enabled: $("supportEnabled").checked,
        welcomeMessage: $("welcomeMessage").value.trim()
    };

    settings.homepage = collectHomepageSettings();
}

// Create form fields

function createField(card, labelText, id, value, type) {
    const label = document.createElement("label");
    label.textContent = labelText;
    label.htmlFor = id;

    const input = document.createElement("input");
    input.id = id;
    input.type = type;
    input.value = value;
    input.required = true;

    if (type === "text") input.maxLength = 100;

    card.append(label, input);
    return input;
}

function createButton(text, className, action) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = text;
    button.className = className;
    button.onclick = action;

    return button;
}

// Logo upload

async function uploadLogo(file) {
    if (!file) {
        throw new Error("Please choose a logo.");
    }

    if (file.size > 5 * 1024 * 1024) {
        throw new Error("Logo must be under 5 MB.");
    }

    const formData = new FormData();
    formData.append("logo", file);

    const data = await api("/api/admin/upload-logo", {
        method: "POST",
        body: formData
    });

    return data.image;
}

// Render game cards

function renderGames() {
    $("gameList").replaceChildren();

    settings.games.forEach((game, index) => {
        const card = document.createElement("article");
        card.className = "game-card";

        const header = document.createElement("div");
        header.className = "game-header";

        const image = document.createElement("img");
        image.src = "/images/" + game.image;
        image.alt = game.name;

        const title = document.createElement("h3");
        title.textContent = game.name;

        header.append(image, title);
        card.append(header);

        createField(
            card, "Game Name",
            game.id + "-name", game.name, "text"
        );

        createField(
            card, "Player Access URL",
            game.id + "-player", game.player, "url"
        );

        createField(
            card, "Agent Access URL",
            game.id + "-agent", game.agent, "url"
        );

        // Replace logo

        const logoLabel = document.createElement("label");
        logoLabel.textContent = "Replace Game Logo";

        const logoInput = document.createElement("input");
        logoInput.type = "file";
        logoInput.accept = "image/png,image/jpeg,image/webp";

        logoInput.onchange = async () => {
            if (busy || !logoInput.files[0]) return;

            collectSettings();
            setBusy(true);
            setStatus("Uploading logo...");

            try {
                const filename = await uploadLogo(
                    logoInput.files[0]
                );

                const target = settings.games.find(
                    item => item.id === game.id
                );

                target.image = filename;

                renderGames();

                setStatus(
                    "Logo uploaded. Click Save Changes.",
                    "success"
                );

            } catch (error) {
                handleError(error);
            } finally {
                setBusy(false);
            }
        };

        logoLabel.append(logoInput);
        card.append(logoLabel);

        // Enable or disable game

        const toggleLabel = document.createElement("label");
        toggleLabel.className = "toggle-label";

        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.id = game.id + "-enabled";
        toggle.checked = game.enabled;

        toggleLabel.append(toggle, "Enable this game");
        card.append(toggleLabel);

        // Game actions

        const actions = document.createElement("div");
        actions.className = "game-actions";

        const up = createButton(
            "↑ Move Up",
            "reorder-button",
            () => moveGame(game.id, -1)
        );

        const down = createButton(
            "↓ Move Down",
            "reorder-button",
            () => moveGame(game.id, 1)
        );

        up.disabled = index === 0;
        down.disabled = index === settings.games.length - 1;

        up.dataset.boundary = String(up.disabled);
        down.dataset.boundary = String(down.disabled);

        const remove = createButton(
            "Delete Game",
            "delete-button",
            () => deleteGame(game.id)
        );

        actions.append(up, down, remove);
        card.append(actions);

        $("gameList").append(card);
    });
}

// Reorder games

function moveGame(id, direction) {
    if (busy) return;

    collectSettings();

    const index = settings.games.findIndex(
        game => game.id === id
    );

    const next = index + direction;

    if (index < 0 || next < 0 ||
        next >= settings.games.length) return;

    const game = settings.games.splice(index, 1)[0];

    settings.games.splice(next, 0, game);

    renderGames();

    setStatus("Order changed. Click Save Changes.");
}

// Delete game

function deleteGame(id) {
    if (busy) return;

    collectSettings();

    const game = settings.games.find(
        item => item.id === id
    );

    if (!game) return;

    if (!confirm("Remove " + game.name + "?")) return;

    settings.games = settings.games.filter(
        item => item.id !== id
    );

    renderGames();

    setStatus("Game removed. Click Save Changes.");
}

// Add game panel

$("addGame").onclick = () => {
    $("newGamePanel").hidden = false;
    $("newGameName").focus();
};

function closeNewGame() {
    $("newGamePanel").hidden = true;
    $("newGameName").value = "";
    $("newGameLogo").value = "";
    $("newGamePlayer").value = "";
    $("newGameAgent").value = "";
    $("newGameEnabled").checked = true;
    $("newGamePreview").hidden = true;
    $("newGamePreview").removeAttribute("src");
    $("newGameStatus").textContent = "";
}

$("cancelAddGame").onclick = closeNewGame;

// Preview selected logo

$("newGameLogo").onchange = () => {
    const file = $("newGameLogo").files[0];

    if (!file) {
        $("newGamePreview").hidden = true;
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        $("newGameLogo").value = "";
        $("newGamePreview").hidden = true;
        $("newGameStatus").textContent =
            "Logo must be under 5 MB.";
        return;
    }

    const reader = new FileReader();

    reader.onload = () => {
        $("newGamePreview").src = reader.result;
        $("newGamePreview").hidden = false;
    };

    reader.readAsDataURL(file);
};

// URL validation

function validUrl(value) {
    try {
        const url = new URL(value);

        return ["https:", "http:"].includes(url.protocol)
            && !url.username
            && !url.password;
    } catch {
        return false;
    }
}

// Add a new game

$("confirmAddGame").onclick = async () => {
    if (busy || !settings) return;

    collectSettings();

    const name = $("newGameName").value.trim();
    const player = $("newGamePlayer").value.trim();
    const agent = $("newGameAgent").value.trim();
    const file = $("newGameLogo").files[0];
    const enabled = $("newGameEnabled").checked;

    if (!name || !file ||
        !validUrl(player) || !validUrl(agent)) {

        $("newGameStatus").textContent =
            "Complete all fields with valid URLs and a logo.";
        return;
    }

    if (settings.games.some(
        game => game.name.toLowerCase() === name.toLowerCase()
    )) {
        $("newGameStatus").textContent =
            "A game with this name already exists.";
        return;
    }

    if (settings.games.length >= 500) {
        $("newGameStatus").textContent =
            "Maximum game limit reached.";
        return;
    }

    setBusy(true);

    $("newGameStatus").textContent = "Uploading game logo...";

    try {
        const image = await uploadLogo(file);

        settings.games.push({
            id: "game-" + crypto.randomUUID(),
            name,
            image,
            player,
            agent,
            enabled
        });

        closeNewGame();
        renderGames();

        setStatus(
            "Game added. Click Save Changes.",
            "success"
        );

    } catch (error) {
        if (error.status === 401) {
            handleError(error);
        } else {
            $("newGameStatus").textContent = error.message;
        }
    } finally {
        setBusy(false);
    }
};

// Display saved settings

function renderSettings() {
    renderGames();
    renderHomepageSettings();

    $("facebook").value = settings.social.facebook;
    $("telegram").value = settings.social.telegram;
    $("whatsapp").value = settings.social.whatsapp;

    $("supportEnabled").checked =
        settings.support.enabled;

    $("welcomeMessage").value =
        settings.support.welcomeMessage;

    updateStatistics();
}

// Load settings

async function loadSettings() {
    setBusy(true);
    setStatus("Loading settings...");

    try {
        const data = await api("/api/admin/settings");

        settings = data.settings;

        closeNewGame();
        renderSettings();

        setStatus(
            "Settings loaded successfully.",
            "success"
        );

    } catch (error) {
        handleError(error);
    } finally {
        setBusy(false);
    }
}

// Save settings

$("settingsForm").noValidate = true;

$("settingsForm").onsubmit = async e => {
    e.preventDefault();

    if (busy || !settings) return;

    if (!$("newGamePanel").hidden) {
        setStatus(
            "Finish or cancel the new game form first.",
            "error"
        );
        return;
    }

    collectSettings();

    const names = new Set();

    for (const game of settings.games) {
        if (!game.name ||
            !validUrl(game.player) ||
            !validUrl(game.agent)) {

            openSection("gameSection");

            setStatus(
                "Invalid details for " + game.name,
                "error"
            );
            return;
        }

        const name = game.name.toLowerCase();

        if (names.has(name)) {
            setStatus("Duplicate game name.", "error");
            return;
        }

        names.add(name);
    }

    for (const url of Object.values(settings.social)) {
        if (url && !validUrl(url)) {
            openSection("socialSection");
            setStatus("Invalid social media URL.", "error");
            return;
        }
    }

    setBusy(true);

    $("saveSettings").textContent = "Saving...";
    setStatus("Saving changes...");

    try {
        const data = await api("/api/admin/settings", {
            method: "PUT",
            body: JSON.stringify(settings)
        });

        settings = data.settings;

        renderSettings();

        setStatus(
            "Changes saved successfully!",
            "success"
        );

    } catch (error) {
        handleError(error);
    } finally {
        setBusy(false);
        $("saveSettings").textContent = "Save Changes";
    }
};

// Reload settings

$("reloadSettings").onclick = () => {
    if (busy) return;

    if (confirm("Reload settings? Unsaved changes will be lost.")) {
        loadSettings();
    }
};

// Initialize admin portal

checkSession();
/* Live Support Inbox */

(() => {
    const list = document.getElementById('conversationList');
    const panel = document.getElementById('conversationPanel');
    const title = document.getElementById('conversationTitle');
    const messages = document.getElementById('adminMessages');
    const replyForm = document.getElementById('adminReplyForm');
    const replyInput = document.getElementById('adminReplyInput');
    const refresh = document.getElementById('refreshInbox');

    if (!list || !panel || !replyForm || !refresh) return;

    let conversations = [];
    let selectedId = null;
    let loading = false;
    let sending = false;

    replyInput.maxLength = 2000;

    const attachmentInput = $("adminAttachment");
    const uploadStatus = $("adminUploadStatus");

    let attachmentConversation = null;

    function clearAdminAttachment() {
        attachmentInput.value = "";
        attachmentConversation = null;
        $("adminFileName").textContent = "";
        $("adminFileSelection").hidden = true;
        uploadStatus.textContent = "";
    }

    $("adminAttach").onclick = () => {
        if (selectedId && !sending && !inboxActionBusy) {
            attachmentConversation = selectedId;
            attachmentInput.click();
        }
    };

    $("adminRemoveFile").onclick = () => {
        if (!sending) clearAdminAttachment();
    };

    attachmentInput.onchange = () => {
        const file = attachmentInput.files[0];

        if (!file || attachmentConversation !== selectedId) {
            clearAdminAttachment();
            return;
        }

        const allowed = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf"
        ];

        if (!allowed.includes(file.type) ||
            file.size > 10 * 1024 * 1024 ||
            file.size === 0) {

            clearAdminAttachment();

            uploadStatus.textContent =
                "Choose a JPG, PNG, WebP or PDF up to 10 MB.";
            return;
        }

        $("adminFileName").textContent = file.name;
        $("adminFileSelection").hidden = false;
        uploadStatus.textContent = "";
    };



    const inboxNav = document.querySelector(
        '[data-section="inboxSection"]'
    );

    const originalTitle = document.title;
    const seenMessages = new Set();

    let notificationsReady = false;
    let audioContext = null;
    let soundEnabled = true;

    const unreadBadge = document.createElement("span");
    unreadBadge.className = "inbox-unread-badge";
    unreadBadge.hidden = true;

    inboxNav.appendChild(unreadBadge);

    const soundButton = document.createElement("button");
    soundButton.type = "button";
    soundButton.className = "support-sound-button";
    soundButton.textContent = "Sound: ON";
    soundButton.setAttribute("aria-pressed", "true");

    refresh.after(soundButton);

    function unlockAudio() {
        try {
            const Audio = window.AudioContext ||
                window.webkitAudioContext;

            if (!Audio) return;

            if (!audioContext) {
                audioContext = new Audio();
            }

            if (audioContext.state === "suspended") {
                audioContext.resume().catch(() => {});
            }
        } catch (error) {
            console.warn("Audio unavailable.");
        }
    }

    document.addEventListener("click", unlockAudio);

    soundButton.onclick = () => {
        soundEnabled = !soundEnabled;

        soundButton.textContent = soundEnabled
            ? "Sound: ON"
            : "Sound: OFF";

        soundButton.setAttribute(
            "aria-pressed", String(soundEnabled)
        );

        if (soundEnabled) {
            unlockAudio();
            playNotificationSound();
        }
    };

    function playNotificationSound() {
        if (!soundEnabled || !audioContext ||
            audioContext.state !== "running") return;

        const now = audioContext.currentTime;

        [660, 880].forEach((frequency, index) => {
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();

            const start = now + index * 0.18;

            oscillator.type = "sine";
            oscillator.frequency.value = frequency;

            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(
                0.18, start + 0.025
            );
            gain.gain.exponentialRampToValueAtTime(
                0.001, start + 0.16
            );

            oscillator.connect(gain);
            gain.connect(audioContext.destination);

            oscillator.start(start);
            oscillator.stop(start + 0.18);
        });
    }

    function inboxIsVisible() {
        return !document.hidden &&
            !document.getElementById("dashboard").hidden &&
            !document.getElementById("inboxSection").hidden;
    }

    let inboxPage = 1;
    let inboxFilter = "all";
    let inboxPagination = null;
    let globalUnread = 0;

    function updateInboxBadge() {
        const total = globalUnread;

        unreadBadge.textContent = total > 99
            ? "99+" : String(total);

        unreadBadge.hidden = total === 0;

        document.title = total
            ? "(" + total + ") " + originalTitle
            : originalTitle;
    }

    function processIncomingMessages(unreadMessages = null) {
        const incoming = Array.isArray(unreadMessages)
            ? unreadMessages
            : conversations.flatMap(conversation =>
                (conversation.messages || []).filter(message =>
                    message.sender === "customer" &&
                    !message.read
                )
            );

        let newCount = 0;
        const currentUnread = new Set();

        for (const message of incoming) {
            currentUnread.add(message.id);

            if (notificationsReady &&
                !seenMessages.has(message.id)) {
                newCount++;
            }
        }

        seenMessages.clear();

        for (const id of currentUnread) {
            seenMessages.add(id);
        }

        notificationsReady = true;

        if (newCount > 0) {
            playNotificationSound();

            showNotification(
                newCount === 1
                    ? "New customer message in Support Inbox."
                    : newCount + " new customer messages.",
                "message"
            );
        }

        updateInboxBadge();
    }

    async function inboxRequest(url, options = {}) {
        const response = await fetch(url, {
            cache: 'no-store',
            ...options
        });

        if (!response.ok) {
            throw new Error('Request failed: ' + response.status);
        }

        return response.json();
    }

    function renderInboxPagination() {
        let controls = document.getElementById("inboxPagination");

        if (!controls) {
            controls = document.createElement("div");
            controls.id = "inboxPagination";
            list.after(controls);
        }

        controls.replaceChildren();

        if (!inboxPagination) {
            controls.hidden = true;
            return;
        }

        controls.hidden = false;

        const previous = document.createElement("button");
        previous.type = "button";
        previous.textContent = "Previous";
        previous.disabled = !inboxPagination.hasPrevious;

        const next = document.createElement("button");
        next.type = "button";
        next.textContent = "Next";
        next.disabled = !inboxPagination.hasNext;

        const info = document.createElement("span");
        info.textContent =
            "Page " + inboxPagination.page +
            " of " + inboxPagination.totalPages +
            " | " + inboxPagination.total + " conversations";

        function changePage(page) {
            if (loading || sending) return;

            inboxPage = page;
            selectedId = null;
            detailCache = null;
            replyInput.value = "";
                clearAdminAttachment();
            panel.hidden = true;

            loadInbox();
        }

        previous.onclick = () => changePage(inboxPage - 1);
        next.onclick = () => changePage(inboxPage + 1);

        controls.append(previous, info, next);
    }

    function renderInboxFilters() {
        let controls = document.getElementById("inboxFilters");

        if (!controls) {
            controls = document.createElement("div");
            controls.id = "inboxFilters";
            list.before(controls);
        }

        controls.replaceChildren();

        const filters = [
            ["all", "All"],
            ["unread", "Unread"],
            ["important", "Important"]
        ];

        for (const [value, label] of filters) {
            const button = document.createElement("button");

            button.type = "button";
            button.textContent = label;
            button.classList.toggle(
                "active", inboxFilter === value
            );

            button.setAttribute(
                "aria-pressed",
                String(inboxFilter === value)
            );

            button.onclick = () => {
                if (loading || sending ||
                    inboxFilter === value) return;

                inboxFilter = value;
                inboxPage = 1;
                selectedId = null;
                detailCache = null;
                replyInput.value = "";
                clearAdminAttachment();
                panel.hidden = true;

                loadInbox();
            };

            controls.appendChild(button);
        }
    }

    function renderInbox() {
        renderInboxFilters();
        renderInboxPagination();
        list.replaceChildren();

        if (!conversations.length) {
            list.textContent = 'No customer conversations yet.';
            panel.hidden = true;
            return;
        }

        for (const conversation of conversations) {
            const button = document.createElement('button');

            button.type = 'button';
            button.className = 'conversation-item';

            if (conversation.id === selectedId) {
                button.classList.add('active');
            }

            if (conversation.unreadCount > 0) {
                button.classList.add('unread');
            }

            const name = document.createElement('strong');

            name.textContent = conversation.customer
          ? conversation.customer.name + ' (@' +
            conversation.customer.username + ')'
          : 'Guest #' + conversation.id.slice(0, 8);

            const preview = document.createElement('p');

            const lastMessage =
                conversation.lastMessage ||
                (conversation.messages || []).slice(-1)[0];

            preview.textContent = lastMessage
                ? lastMessage.text.slice(0, 60)
                : 'No messages';

            const unread = document.createElement('small');

            unread.textContent = conversation.unreadCount > 0
                ? conversation.unreadCount + ' unread'
                : 'Read';

            button.append(name, preview, unread);

            button.onclick = () => {
                if (sending) return;

                if (selectedId !== conversation.id) {
                    replyInput.value = '';
                clearAdminAttachment();
                }

                selectedId = conversation.id;

                renderInbox();
                renderConversation();
                loadInbox();
            };

            list.appendChild(button);
        }

        renderConversation();
    }

    let inboxActionBusy = false;

    function inboxConfirm(heading, description) {
        return new Promise(resolve => {
            const dialog = document.createElement("dialog");
            dialog.className = "inbox-confirm-dialog";

            const title = document.createElement("h3");
            title.textContent = heading;

            const text = document.createElement("p");
            text.textContent = description;

            const actions = document.createElement("div");
            actions.className = "inbox-confirm-actions";

            const cancel = document.createElement("button");
            cancel.type = "button";
            cancel.textContent = "Cancel";

            const confirm = document.createElement("button");
            confirm.type = "button";
            confirm.textContent = "Delete Permanently";
            confirm.className = "inbox-delete";

            function finish(result) {
                dialog.close();
                dialog.remove();
                resolve(result);
            }

            cancel.onclick = () => finish(false);
            confirm.onclick = () => finish(true);

            dialog.oncancel = event => {
                event.preventDefault();
                finish(false);
            };

            actions.append(cancel, confirm);
            dialog.append(title, text, actions);
            document.body.appendChild(dialog);

            dialog.showModal();
            cancel.focus();
        });
    }

    async function confirmInboxDeletion(id, messageId = null) {
        if (inboxActionBusy || sending) return;

        inboxActionBusy = true;

        try {
            const confirmed = await inboxConfirm(
                messageId
                    ? "Delete Message?"
                    : "Delete Conversation?",
                messageId
                    ? "This message will be permanently removed for both sides."
                    : "All messages in this conversation will be permanently deleted. The customer account will remain unaffected."
            );

            if (!confirmed) return;

            let url = "/api/admin/inbox/" +
                encodeURIComponent(id);

            if (messageId) {
                url += "/messages/" +
                    encodeURIComponent(messageId);
            }

            await inboxRequest(url, {
                method: "DELETE"
            });

            detailCache = null;

            if (!messageId && selectedId === id) {
                selectedId = null;
                replyInput.value = "";
                clearAdminAttachment();
                panel.hidden = true;
            }

            showNotification(
                messageId
                    ? "Message deleted successfully."
                    : "Conversation deleted successfully."
            );

        } catch (error) {
            showNotification("Unable to delete.", "error");
        } finally {
            inboxActionBusy = false;
            await loadInbox();
        }
    }



    function renderConversationActions(conversation) {
        let actions = document.getElementById("inboxActions");

        if (!actions) {
            actions = document.createElement("div");
            actions.id = "inboxActions";
            title.after(actions);
        }

        actions.replaceChildren();

        const star = document.createElement("button");
        star.type = "button";
        star.textContent = conversation.important
            ? "★ Important"
            : "☆ Mark Important";

        star.className = "inbox-star";
        star.classList.toggle(
            "active", conversation.important === true
        );

        star.onclick = async () => {
            if (inboxActionBusy || sending || loading) return;

            inboxActionBusy = true;

            try {
                await inboxRequest(
                    "/api/admin/inbox/" +
                    encodeURIComponent(conversation.id) +
                    "/important",
                    {
                        method: "PATCH",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            important: !conversation.important
                        })
                    }
                );

                showNotification("Important status updated.");

            } catch (error) {
                showNotification(
                    "Unable to update important status.",
                    "error"
                );
            } finally {
                inboxActionBusy = false;
                await loadInbox();
            }
        };

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "inbox-delete";
        remove.textContent = "Delete Conversation";

        remove.onclick = async () => {
            if (inboxActionBusy || sending || loading) return;

            await confirmInboxDeletion(conversation.id);
        };

        actions.append(star, remove);
    }

    function renderConversation() {
        const conversation = conversations.find(
            c => c.id === selectedId
        );

        if (!conversation) {
            panel.hidden = true;
            return;
        }

        panel.hidden = false;
        renderConversationActions(conversation);

        const customer = conversation.customer;

      title.textContent = customer
        ? customer.name
        : 'Guest #' + conversation.id.slice(0, 8);

      let profile = document.getElementById(
        'supportCustomerProfile'
      );

      if (!profile) {
        profile = document.createElement('div');
        profile.id = 'supportCustomerProfile';
        title.after(profile);
      }

      profile.replaceChildren();

      function addDetail(label, value) {
        const row = document.createElement('p');
        const strong = document.createElement('strong');
        strong.textContent = label + ': ';
        row.append(strong, document.createTextNode(value));
        profile.appendChild(row);
      }

      if (customer) {
        addDetail('Username', '@' + customer.username);
        addDetail('Customer ID', customer.id);
        addDetail('Status', customer.status);

        const heading = document.createElement('h4');
        heading.textContent = 'Linked Game Accounts';
        profile.appendChild(heading);

        const accounts = customer.gameAccounts || [];

        if (!accounts.length) {
          addDetail('Accounts', 'No linked games');
        }

        for (const account of accounts) {
          addDetail(account.gameName, account.username);
        }
      } else {
        addDetail('Account type', 'Guest or unidentified');
      }

        messages.replaceChildren();

        for (const message of conversation.messages) {
            const bubble = document.createElement('div');

            bubble.className = 'admin-message ' +
                (message.sender === 'admin'
                    ? 'admin'
                    : 'customer');

            const text = document.createElement('div');
            text.textContent = message.text;

            const time = document.createElement('small');

            time.textContent = new Date(
                message.createdAt
            ).toLocaleString();

            const removeMessage = document.createElement("button");

            removeMessage.type = "button";
            removeMessage.className = "message-delete-button";
            removeMessage.textContent = "Delete";
            removeMessage.title = "Delete this message";
            removeMessage.setAttribute(
                "aria-label", "Delete this message"
            );

            removeMessage.onclick = async () => {
                if (inboxActionBusy || sending || loading) return;

                await confirmInboxDeletion(
                    conversation.id,
                    message.id
                );
            };



            bubble.appendChild(text);

            for (const attachment of message.attachments || []) {
                const url =
                    "/api/admin/conversations/" +
                    encodeURIComponent(conversation.id) +
                    "/attachments/" +
                    encodeURIComponent(attachment.id);

                const item = document.createElement("div");
                item.className = "admin-chat-attachment";

                if (attachment.mimeType.startsWith("image/")) {
                    const image = document.createElement("img");
                    image.src = url + "?preview=1";
                    image.alt = attachment.name;
                    image.loading = "lazy";
                    item.appendChild(image);
                }

                const link = document.createElement("a");
                link.href = url;
                link.download = attachment.name;
                link.textContent = "↓ " + attachment.name;

                item.appendChild(link);
                bubble.appendChild(item);
            }

            bubble.append(time, removeMessage);

            messages.appendChild(bubble);
        }

        messages.scrollTop = messages.scrollHeight;
    }

    let detailCache = null;

    async function loadSelectedConversation() {
        const id = selectedId;

        if (!id) {
            detailCache = null;
            return;
        }

        let url = "/api/admin/inbox/" +
            encodeURIComponent(id);

        if (detailCache && detailCache.id === id) {
            url += "?revision=" +
                encodeURIComponent(detailCache.revision);
        }

        const data = await inboxRequest(url);

        if (selectedId !== id ||
            document.getElementById("dashboard").hidden) {
            return;
        }

        if (data.unchanged !== true) {
            if (!Array.isArray(data.messages)) {
                throw new Error("Invalid conversation response");
            }

            detailCache = {
                id,
                revision: data.revision,
                messages: data.messages
            };
        }

        if (!detailCache || detailCache.id !== id) {
            throw new Error("Conversation cache unavailable");
        }

        const conversation = conversations.find(
            c => c.id === id
        );

        if (conversation) {
            conversation.messages = detailCache.messages;
            conversation.customer = data.customer;
        }
    }

    async function loadInbox() {
        if (document.getElementById("dashboard").hidden) {
            notificationsReady = false;
            detailCache = null;
            inboxPage = 1;
            inboxFilter = "all";
            inboxPagination = null;
            globalUnread = 0;

            clearAdminAttachment();
            replyInput.value = "";
            seenMessages.clear();
            conversations = [];
            selectedId = null;
            updateInboxBadge();
            return;
        }

        if (loading || sending || inboxActionBusy) return;



        loading = true;

        try {
            const data = await inboxRequest(
                '/api/admin/inbox?page=' + inboxPage +
                '&filter=' + encodeURIComponent(inboxFilter)
            );

            if (document.getElementById("dashboard").hidden) return;

            inboxPagination = data.pagination;
            inboxPage = inboxPagination?.page || 1;
            globalUnread = Number(data.totalUnread || 0);

            conversations = (data.conversations || []).map(
                conversation => ({
                    ...conversation,
                    messages: detailCache &&
                        detailCache.id === conversation.id
                        ? detailCache.messages
                        : []
                })
            );

            processIncomingMessages(data.unreadMessages);

            await loadSelectedConversation();

            if (document.getElementById("dashboard").hidden) return;

            renderInbox();

            const selected = conversations.find(
                c => c.id === selectedId
            );

            if (selected && selected.unreadCount > 0 &&
                inboxIsVisible()) {

                const ids = (selected.messages || [])
                    .filter(message =>
                        message.sender === "customer" &&
                        message.read === false
                    )
                    .map(message => message.id);

                for (let i = 0; i < ids.length; i += 500) {
                    if (selectedId !== selected.id ||
                        !inboxIsVisible()) break;

                    const batch = ids.slice(i, i + 500);

                    const result = await inboxRequest(
                        "/api/admin/conversations/" +
                        encodeURIComponent(selected.id) +
                        "/read",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify({
                                messageIds: batch
                            })
                        }
                    );

                    const marked = new Set(batch);

                    for (const message of selected.messages) {
                        if (marked.has(message.id)) {
                            message.read = true;
                        }
                    }

                    globalUnread = Math.max(
                        0,
                        globalUnread - (result.markedRead || 0)
                    );

                    selected.unreadCount = Math.max(
                        0,
                        selected.unreadCount -
                        (result.markedRead || 0)
                    );
                }

                updateInboxBadge();
                renderInbox();
            }

        } catch (error) {
            console.error('Inbox error:', error);

            conversations = [];
            selectedId = null;
            replyInput.value = '';
                clearAdminAttachment();
            list.textContent = 'Unable to load inbox.';
            messages.replaceChildren();
            panel.hidden = true;

        } finally {
            loading = false;
        }
    }



    replyForm.onsubmit = async event => {
        event.preventDefault();

        if (!selectedId || sending || loading ||
            inboxActionBusy || $("dashboard").hidden) return;

        const id = selectedId;
        const message = replyInput.value.trim();
        const file = attachmentInput.files[0];

        if (!message && !file) return;

        if (file && attachmentConversation !== id) {
            clearAdminAttachment();
            uploadStatus.textContent =
                "Conversation changed. Select the file again.";
            return;
        }

        sending = true;

        const controls = [
            replyInput,
            attachmentInput,
            $("adminAttach"),
            $("adminRemoveFile"),
            $("adminSendReply")
        ];

        controls.forEach(control => control.disabled = true);

        uploadStatus.textContent =
            file ? "Uploading attachment..." : "Sending...";

        try {
            const base =
                "/api/admin/conversations/" +
                encodeURIComponent(id);

            let response;

            if (file) {
                const body = new FormData();
                body.append("attachment", file);

                if (message) body.append("message", message);

                response = await fetch(base + "/attachment", {
                    method: "POST",
                    body
                });

            } else {
                response = await fetch(base + "/reply", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ message })
                });
            }

            const data = await response.json();

            if (!response.ok || data.success === false) {
                throw new Error(data.error || "Unable to send reply.");
            }

            if (selectedId === id) {
                replyInput.value = "";
                clearAdminAttachment();
            }

        } catch (error) {
            uploadStatus.textContent = error.message;

        } finally {
            sending = false;

            controls.forEach(control => control.disabled = false);

            await loadInbox();
        }
    };

    refresh.onclick = loadInbox;

    inboxNav.addEventListener("click", loadInbox);

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) loadInbox();
    });

    function scheduleInboxPolling() {
        const delay = document.hidden ? 15000 : 3000;

        setTimeout(async () => {
            try {
                await loadInbox();
            } finally {
                scheduleInboxPolling();
            }
        }, delay);
    }

    scheduleInboxPolling();

    loadInbox();
})();
// Admin customer management
(() => {
  const list = document.getElementById("customerList");
  const stats = document.getElementById("customerStats");
  const search = document.getElementById("customerSearch");
  const refresh = document.getElementById("refreshCustomers");

  if (!list || !stats || !search || !refresh) return;

  let customers = [];

  async function request(url, options = {}) {
    const response = await fetch(url, {
      cache: "no-store",
      ...options
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Request failed.");
    }

    return data;
  }

  function button(label, action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.onclick = action;
    return btn;
  }

  function renderCustomers() {
    list.replaceChildren();

    const query = search.value.trim().toLowerCase();

    const results = customers.filter(customer =>
      [customer.name, customer.username, customer.id]
        .some(value =>
          String(value).toLowerCase().includes(query)
        )
    );

    if (!results.length) {
      list.textContent = "No customers found.";
      return;
    }

    for (const customer of results) {
      const card = document.createElement("div");
      card.className = "customer-card";

      const name = document.createElement("h3");
      name.textContent = customer.name;

      const username = document.createElement("p");
      username.textContent = "Username: " + customer.username;

      const id = document.createElement("small");
      id.textContent = "Customer ID: " + customer.id;

      const status = document.createElement("p");
      status.textContent = "Status: " + customer.status;
      status.className = customer.status === "active"
        ? "customer-active"
        : "customer-suspended";

      const games = document.createElement("p");
      games.textContent = "Linked game accounts: " +
        (customer.gameAccounts || []).length;

      const actions = document.createElement("div");
      actions.className = "customer-actions";

      actions.appendChild(button("Edit Profile", async () => {
        const profile = await customerDialog({
          title: "Edit Customer Profile",
          fields: [
            { key: "name", label: "Customer Name", value: customer.name },
            { key: "username", label: "Username", value: customer.username }
          ],
          action: "Save Changes"
        });

        if (!profile) return;
        const { name, username } = profile;

        await updateCustomer(customer.id, { name, username });
      }));

      actions.appendChild(button(
        customer.status === "active" ? "Suspend" : "Reactivate",
        async () => {
          const status = customer.status === "active"
            ? "suspended"
            : "active";

          if (!await customerDialog({
            title: status === "suspended" ? "Suspend Customer" : "Reactivate Customer",
            message: status === "suspended"
              ? "This customer will no longer be able to sign in."
              : "This customer will regain account access.",
            action: status === "suspended" ? "Suspend" : "Reactivate",
            danger: status === "suspended"
          })) {
            return;
          }

          await updateCustomer(customer.id, { status });
        }
      ));



      const deleteCustomerButton = button("Delete Customer", async () => {
        const confirmed = await customerDialog({
          title: "Delete Customer",
          message: "Permanently delete " + customer.name +
            " and all linked game account records? This cannot be undone.",
          action: "Delete Permanently",
          danger: true
        });

        if (!confirmed) return;

        try {
          await request(
            "/api/admin/customers/" + encodeURIComponent(customer.id),
            { method: "DELETE" }
          );

          await loadCustomers();
          showNotification("Customer deleted successfully.");
        } catch (error) {
          showNotification(error.message, "error");
        }
      });

      deleteCustomerButton.classList.add("customer-danger");
      actions.appendChild(deleteCustomerButton);

      const linkedAccounts = document.createElement("div");
      linkedAccounts.className = "linked-accounts";

      for (const account of customer.gameAccounts || []) {
        const row = document.createElement("div");
        row.className = "linked-account";

        const info = document.createElement("span");
        info.textContent = account.gameName + ": " + account.username;

        const remove = button("Remove", async () => {
          if (!await customerDialog({
            title: "Remove Linked Account",
            message: "Remove this game account from the customer profile?",
            action: "Remove Account",
            danger: true
          })) return;

          try {
            await request(
              "/api/admin/customers/" +
              encodeURIComponent(customer.id) +
              "/games/" +
              encodeURIComponent(account.id),
              { method: "DELETE" }
            );

            await loadCustomers();
          } catch (error) {
            showNotification(error.message, "error");
          }
        });

        row.append(info, remove);
        linkedAccounts.appendChild(row);
      }

      actions.appendChild(button("Link Game Account", async () => {
        try {
          const data = await request("/api/admin/settings");
          const available = data.settings.games.filter(g => g.enabled);

          const selection = await selectGameAccount(available);
          if (!selection) return;

          const { game, username } = selection;

          await request(
            "/api/admin/customers/" +
            encodeURIComponent(customer.id) + "/games",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                gameId: game.id,
                username: username.trim()
              })
            }
          );

          await loadCustomers();
        } catch (error) {
          showNotification(error.message, "error");
        }
      }));

      card.append(name, username, id, status, games, linkedAccounts, actions);

      list.appendChild(card);
    }
  }

  async function updateCustomer(id, changes) {
    try {
      await request("/api/admin/customers/" + encodeURIComponent(id), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(changes)
      });

      await loadCustomers();

    } catch (error) {
      showNotification(error.message, "error");
    }
  }

  async function loadCustomers() {
    try {
      const data = await request("/api/admin/customers");

      customers = data.customers;

      stats.textContent =
        "Total customers: " + data.total +
        " | Active: " + data.active +
        " | Suspended: " + (data.total - data.active);

      renderCustomers();

    } catch (error) {
      list.replaceChildren();
      stats.textContent = "";
      customers = [];
      list.textContent = error.message;
    }
  }

  search.addEventListener("input", renderCustomers);

  refresh.onclick = loadCustomers;

  document.querySelector('[data-section="customersSection"]')
    .addEventListener("click", loadCustomers);
})();

function selectGameAccount(games) {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "game-link-dialog";

    const heading = document.createElement("h2");
    heading.textContent = "Link Game Account";

    const label = document.createElement("label");
    label.textContent = "Select Game";

    const select = document.createElement("select");

    for (const game of games) {
      const option = document.createElement("option");
      option.value = game.id;
      option.textContent = game.name;
      select.appendChild(option);
    }

    const userLabel = document.createElement("label");
    userLabel.textContent = "Game Username";

    const input = document.createElement("input");
    input.placeholder = "Enter game username";
    input.maxLength = 100;
    input.autocomplete = "off";

    const save = document.createElement("button");
    save.textContent = "Link Account";
    save.type = "button";

    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.type = "button";

    function finish(result) {
      dialog.close();
      dialog.remove();
      resolve(result);
    }

    save.onclick = () => {
      const game = games.find(g => g.id === select.value);

      if (!game || !input.value.trim()) {
        input.focus();
        return;
      }

      finish({
        game,
        username: input.value.trim()
      });
    };

    cancel.onclick = () => finish(null);

    dialog.oncancel = event => {
      event.preventDefault();
      finish(null);
    };

    dialog.append(
      heading, label, select,
      userLabel, input, save, cancel
    );

    document.body.appendChild(dialog);
    dialog.showModal();
  });
}


function showNotification(message, type = "success") {
  let container = document.getElementById("notificationContainer");

  if (!container) {
    container = document.createElement("div");
    container.id = "notificationContainer";
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
  }

  const notification = document.createElement("div");
  notification.className = "admin-notification " + type;

  const title = document.createElement("strong");
  title.textContent = type === "error"
    ? "Request Failed"
    : type === "message"
      ? "New Support Message"
      : "Success";

  const text = document.createElement("p");
  text.textContent = message;

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label", "Dismiss notification");
  close.onclick = () => notification.remove();

  notification.append(title, text, close);
  container.appendChild(notification);

  setTimeout(() => notification.remove(), 6000);
}


function customerDialog(options) {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "customer-dialog";

    const form = document.createElement("form");
    const title = document.createElement("h2");
    title.textContent = options.title;
    form.appendChild(title);

    if (options.message) {
      const message = document.createElement("p");
      message.textContent = options.message;
      form.appendChild(message);
    }

    const inputs = {};

    for (const field of options.fields || []) {
      const label = document.createElement("label");
      label.textContent = field.label;

      const input = document.createElement("input");
      input.type = "text";
      input.value = field.value || "";
      input.required = true;
      inputs[field.key] = input;

      label.appendChild(input);
      form.appendChild(label);
    }

    const actions = document.createElement("div");
    actions.className = "customer-dialog-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = options.action || "Confirm";

    if (options.danger) {
      submit.classList.add("customer-danger");
    }

    let result = null;

    cancel.onclick = () => dialog.close();

    form.onsubmit = event => {
      event.preventDefault();

      result = options.fields
        ? Object.fromEntries(
            Object.entries(inputs).map(
              ([key, input]) => [key, input.value.trim()]
            )
          )
        : true;

      dialog.close();
    };

    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    }, { once: true });

    actions.append(cancel, submit);
    form.appendChild(actions);
    dialog.appendChild(form);
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}
