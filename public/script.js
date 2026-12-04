
/* Game directory */

const games = [];

const $ = id => document.getElementById(id);

let mode = 'player';

/* Render game cards */

function render() {
    $('grid').replaceChildren();

    for (const game of games) {

        const card = document.createElement('article');
        card.className = 'card';

        const img = document.createElement('img');
       img.src = `images/${/\.(png|jpg|jpeg|webp)$/i.test(game.image) ? game.image : game.image + '.png'}`;
        img.alt = game.name;

        const title = document.createElement('h3');
        title.textContent = game.name;

        const btn = document.createElement('button');
        btn.type = 'button';

        btn.textContent = mode === 'player'
            ? 'Player Access'
            : 'Agent Access';

        const destination = mode === 'player'
            ? game.player
            : game.agent;

        btn.onclick = () => {
            window.open(
                destination,
                '_blank',
                'noopener,noreferrer'
            );
        };

        card.append(img, title, btn);
        $('grid').append(card);
    }

    $('status').textContent = mode === 'player'
        ? 'Select your game'
        : 'Select your agent portal';

    for (const tab of ['player', 'agent']) {
        $(tab).setAttribute(
            'aria-pressed',
            String(tab === mode)
        );
    }
}

/* Player and Agent tabs */

for (const tab of ['player', 'agent']) {
    $(tab).onclick = () => {
        mode = tab;
        render();
    };
}

/* Permanent yellow logo */

$('logo').src = 'images/brand-original.jpg';

/* Login window */

$('brand').onclick = () => {
    $('loginModal').showModal();
};

$('closeLogin').onclick = () => {
    $('loginModal').close();
};

$('loginForm').onsubmit = e => {
    e.preventDefault();

    $('loginStatus').textContent =
        'Authentication is not connected yet.';
};

/* Live support interface */

let chatLoading = false;
let lastChatSignature = null;
let chatRevision = null;
let chatConversation = null;
let cachedChatMessages = [];
let chatSending = false;
let chatUnreadIds = new Set();
let chatGeneration = 0;

const chatBadge = document.createElement("span");
chatBadge.id = "chatUnreadBadge";
chatBadge.hidden = true;
chatBadge.setAttribute("aria-live", "polite");
$("chat").appendChild(chatBadge);

function updateChatBadge() {
    const count = chatUnreadIds.size;

    chatBadge.textContent = count > 99 ? "99+" : String(count);
    chatBadge.hidden = count === 0;

    $("chat").classList.toggle("has-unread", count > 0);
}

function resetChatNotifications() {
    chatRevision = null;
    chatConversation = null;
    cachedChatMessages = [];
    lastChatSignature = null;
    chatGeneration++;
    clearChatAttachment();
    $('chatText').value = '';
    $('chatUploadStatus').textContent = '';

    chatUnreadIds.clear();

    $("messages").querySelectorAll(".chat-message")
        .forEach(element => element.remove());

    updateChatBadge();
}

async function processChatNotifications(messages) {
    const generation = chatGeneration;

    const unread = messages.filter(message =>
        message.sender === "admin" &&
        message.read === false
    );

    chatUnreadIds = new Set(
        unread.map(message => message.id)
    );

    updateChatBadge();

    if ($("panel").hidden || document.hidden ||
        unread.length === 0) {
        return;
    }

    try {
        const ids = unread.map(message => message.id);

        for (let i = 0; i < ids.length; i += 500) {
            if (generation !== chatGeneration ||
                $("panel").hidden || document.hidden) {
                break;
            }

            const batch = ids.slice(i, i + 500);

            const response = await fetch(
                "/api/support/messages/read",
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

            if (!response.ok) {
                throw new Error("Read status update failed");
            }

            if (generation !== chatGeneration) return;

            for (const id of batch) {
                chatUnreadIds.delete(id);
            }

            updateChatBadge();
        }

    } catch (error) {
        console.error("Read tracking error:", error);
    }
}

async function loadChatMessages() {
    if (chatLoading) return;

    chatLoading = true;
    const generation = chatGeneration;

    try {
        const params = new URLSearchParams({
            optimized: "1"
        });

        if (chatRevision !== null && chatConversation !== null) {
            params.set("revision", chatRevision);
            params.set("conversation", chatConversation);
        }

        const response = await fetch(
            "/api/support/messages?" + params.toString(),
            { cache: "no-store" }
        );

        if (!response.ok) {
            throw new Error('Unable to load messages');
        }

        const data = await response.json();

        if (generation !== chatGeneration) return;

        if (data.unchanged === true) {
            await processChatNotifications(cachedChatMessages);
            return;
        }

        if (!Array.isArray(data.messages)) {
            throw new Error("Invalid message response");
        }

        chatRevision = data.revision ?? null;
        chatConversation = data.conversation ?? null;
        cachedChatMessages = data.messages;

        const signature = JSON.stringify(data.messages);

        if (signature === lastChatSignature) {
            await processChatNotifications(data.messages);
            return;
        }

        const container = $('messages');

        container.querySelectorAll('.chat-message')
            .forEach(element => element.remove());

        for (const message of data.messages) {
            const p = document.createElement('p');

            p.className = 'chat-message';

            p.textContent =
                (message.sender === 'customer'
                    ? 'You: '
                    : 'Support: ') + message.text;


            for (const attachment of message.attachments || []) {
                const url =
                    '/api/support/messages/attachments/' +
                    encodeURIComponent(attachment.id);

                const item = document.createElement('span');
                item.className = 'chat-attachment';

                if (attachment.mimeType.startsWith('image/')) {
                    const image = document.createElement('img');
                    image.src = url + '?preview=1';
                    image.alt = attachment.name;
                    image.loading = 'lazy';
                    item.appendChild(image);
                }

                const link = document.createElement('a');
                link.href = url;
                link.download = attachment.name;
                link.textContent = '↓ ' + attachment.name;

                item.appendChild(link);
                p.appendChild(item);
            }

            container.appendChild(p);
        }

        container.scrollTop = container.scrollHeight;
        lastChatSignature = signature;

        await processChatNotifications(data.messages);

    } catch (error) {
        console.error('Chat loading error:', error);
    } finally {
        chatLoading = false;
    }
}

$('chat').onclick = () => {
    $('panel').hidden = !$('panel').hidden;

    if (!$('panel').hidden) {
        loadChatMessages();
    }
};

$('close').onclick = () => {
    $('panel').hidden = true;
};


const chatForm = $('panel').querySelector('form');
const chatFile = $('chatFile');
const chatText = $('chatText');
const chatUploadStatus = $('chatUploadStatus');

function clearChatAttachment() {
    chatFile.value = '';
    $('chatFileName').textContent = '';
    $('chatFileSelection').hidden = true;
}

$('chatAttach').onclick = () => {
    if (!chatSending) chatFile.click();
};

$('chatRemoveFile').onclick = () => {
    if (!chatSending) clearChatAttachment();
};

chatFile.onchange = () => {
    const file = chatFile.files[0];

    chatUploadStatus.textContent = '';

    if (!file) {
        clearChatAttachment();
        return;
    }

    const allowed = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf'
    ];

    if (!allowed.includes(file.type) ||
        file.size > 10 * 1024 * 1024 ||
        file.size === 0) {

        clearChatAttachment();

        chatUploadStatus.textContent =
            'Choose a JPG, PNG, WebP or PDF up to 10 MB.';
        return;
    }

    $('chatFileName').textContent = file.name;
    $('chatFileSelection').hidden = false;
};

chatForm.onsubmit = async e => {
    e.preventDefault();

    if (chatSending) return;

    const message = chatText.value.trim();
    const file = chatFile.files[0];

    if (!message && !file) return;

    const generation = chatGeneration;

    chatSending = true;

    const controls = [
        chatText,
        chatFile,
        $('chatAttach'),
        $('chatRemoveFile'),
        $('chatSend')
    ];

    controls.forEach(control => control.disabled = true);

    chatUploadStatus.textContent =
        file ? 'Uploading attachment...' : 'Sending...';

    try {
        let response;

        if (file) {
            const body = new FormData();

            body.append('attachment', file);

            if (message) body.append('message', message);

            response = await fetch(
                '/api/support/messages/attachment',
                { method: 'POST', body }
            );
        } else {
            response = await fetch('/api/support/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ message })
            });
        }

        const data = await response.json();

        if (!response.ok || data.success === false) {
            throw new Error(data.error || 'Unable to send.');
        }

        if (generation === chatGeneration) {
            chatText.value = '';
            clearChatAttachment();
            chatUploadStatus.textContent = '';
            await loadChatMessages();
        }

    } catch (error) {
        if (generation === chatGeneration) {
            chatUploadStatus.textContent =
                error.message || 'Delivery failed. Try again.';
        }
    } finally {
        chatSending = false;
        controls.forEach(control => control.disabled = false);
    }
};

async function scheduleChatPolling() {
    const delay = document.hidden
        ? 30000
        : $("panel").hidden ? 5000 : 3000;

    setTimeout(async () => {
        try {
            if (!$("chat").hidden && !chatSending) {
                await loadChatMessages();
            }
        } finally {
            scheduleChatPolling();
        }
    }, delay);
}

scheduleChatPolling();
/* Initialize website */

render();


// Golden winner celebration animation

let winnerFireworksFrame = 0;

function startWinnerFireworks(duration) {
    const canvas = document.getElementById("winnerFireworks");
    const section = document.getElementById("topWinners");

    cancelAnimationFrame(winnerFireworksFrame);

    if (!canvas || !section) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (
        section.hidden ||
        document.hidden ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) return;

    const rect = section.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    if (!width || !height) return;

    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const colors = [
        "#ffd700",
        "#ffdf80",
        "#fff4c2",
        "#f5b942",
        "#ffffff"
    ];

    const particles = [];
    const durationMs = Math.min(10, Math.max(1, duration || 6)) * 1000;

    let startTime = null;
    let lastBurst = -1000;
    let previousTime = null;

    function burst() {
        const x = width * (0.1 + Math.random() * 0.8);
        const y = height * (0.15 + Math.random() * 0.6);

        for (let i = 0; i < 36; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 0.8 + Math.random() * 2.8;

            particles.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1,
                size: 1 + Math.random() * 1.8,
                color: colors[
                    Math.floor(Math.random() * colors.length)
                ]
            });
        }
    }

    function animate(time) {
        if (section.hidden || document.hidden) {
            ctx.clearRect(0, 0, width, height);
            return;
        }

        if (startTime === null) startTime = time;

        const elapsed = time - startTime;
        const delta = previousTime === null
            ? 1
            : Math.min((time - previousTime) / 16.67, 3);

        previousTime = time;

        ctx.clearRect(0, 0, width, height);

        if (
            elapsed < durationMs &&
            elapsed - lastBurst >= 650
        ) {
            burst();
            lastBurst = elapsed;
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const particle = particles[i];

            particle.x += particle.vx * delta;
            particle.y += particle.vy * delta;
            particle.vy += 0.025 * delta;
            particle.life -= 0.018 * delta;

            if (particle.life <= 0) {
                particles.splice(i, 1);
                continue;
            }

            ctx.globalAlpha = particle.life;
            ctx.fillStyle = particle.color;

            ctx.beginPath();
            ctx.arc(
                particle.x,
                particle.y,
                particle.size,
                0,
                Math.PI * 2
            );
            ctx.fill();
        }

        ctx.globalAlpha = 1;

        if (elapsed < durationMs || particles.length > 0) {
            winnerFireworksFrame =
                requestAnimationFrame(animate);
        } else {
            ctx.clearRect(0, 0, width, height);
        }
    }

    winnerFireworksFrame = requestAnimationFrame(animate);
}

// Render homepage winner cards

function renderTopWinners(homepage) {
    const section = document.getElementById("topWinners");
    const heading = document.getElementById("topWinnersHeading");
    const cards = document.getElementById("winnerCards");

    if (!section || !heading || !cards) return;

    section.hidden = true;
    cards.replaceChildren();

    if (!homepage || homepage.winnersEnabled !== true) return;

    const count = homepage.winnerCount;

    if (![3, 4].includes(count)) return;
    if (!Array.isArray(homepage.winners)) return;

    const winners = homepage.winners
        .filter(winner =>
            winner &&
            typeof winner.name === "string" &&
            winner.name.trim() &&
            typeof winner.amount === "number" &&
            Number.isFinite(winner.amount) &&
            winner.amount > 0
        )
        .sort((a, b) => b.amount - a.amount)
        .slice(0, count);

    if (winners.length !== count) return;

    heading.textContent =
        "🏆 " + (homepage.winnerHeading || "Top Winners");

    cards.dataset.count = String(count);

    const currency = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD"
    });

    winners.forEach((winner, index) => {
        const card = document.createElement("div");
        card.className = "winner-card";

        const name = document.createElement("span");
        name.className = "winner-name";
        name.textContent = (index + 1) + ". " + winner.name;

        const amount = document.createElement("span");
        amount.className = "winner-amount";
        amount.textContent = currency.format(winner.amount);

        card.append(name, amount);
        cards.appendChild(card);
    });

    section.hidden = false;

    if (
        homepage.fireworksEnabled === true &&
        !document.body.classList.contains("animations-paused")
    ) {
        startWinnerFireworks(homepage.fireworksDuration);
    }
}

async function loadGamesFromBackend() {
    try {
        const response = await fetch('/api/settings', {
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error('Unable to load settings');
        }

        const data = await response.json();

        if (!Array.isArray(data.games)) {
            throw new Error('Invalid game list');
        }

        games.splice(0, games.length, ...data.games);


        const fortuneWheel =
            document.getElementById("heroFortuneWheel");

        if (fortuneWheel) {
            fortuneWheel.hidden =
                data.homepage?.fortuneWheelEnabled !== true;
        }


        const slotMachine =
            document.getElementById("heroSlotMachine");

        if (slotMachine) {
            slotMachine.hidden =
                data.homepage?.slotMachineEnabled !== true;
        }

        renderTopWinners(data.homepage);

        // Social media settings
        const social = data.social || {};

        for (const platform of ['facebook', 'telegram', 'whatsapp']) {
            const button = document.querySelector(
                '.social-links .' + platform
            );

            if (!button) continue;

            const url = social[platform];

            button.disabled = true;
            button.onclick = null;

            if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
                button.disabled = false;

                button.onclick = () => {
                    window.open(url, '_blank', 'noopener,noreferrer');
                };
            }
        }

        // Live support settings
        const support = data.support || {};

        $('chat').hidden = support.enabled !== true;

        if (support.enabled !== true) {
            $('panel').hidden = true;
        }

        if (support.welcomeMessage) {
            const welcome = document.createElement('p');
            welcome.textContent = support.welcomeMessage;
            $('messages').replaceChildren(welcome);
        }

        render();

    } catch (error) {
        console.error('Settings loading failed:', error);
        $('status').textContent = 'Unable to load settings. Please refresh.';
    }
}

loadGamesFromBackend();
// Customer authentication
(() => {
  const form = document.getElementById("loginForm");
  const status = document.getElementById("loginStatus");
  const brand = document.getElementById("brand");
  const modal = document.getElementById("loginModal");

  let customer = null;

  async function checkSession() {
    try {
      const response = await fetch("/api/customer/session", {
        cache: "no-store"
      });

      const data = await response.json();

      customer = data.authenticated ? data.customer : null;

      brand.textContent = customer ? "My Account" : "Login";

    } catch (error) {
      console.error("Session check failed:", error);
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;
    const submit = form.querySelector('button[type="submit"]');

    status.textContent = "Signing in...";
    submit.disabled = true;

    try {
      const response = await fetch("/api/customer/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Login failed.");
      }

      customer = data.customer;
      resetChatNotifications();
      loadChatMessages();

      status.textContent = "Welcome, " + customer.name;

      brand.textContent = "My Account";

      form.reset();

      setTimeout(() => {
        modal.close();
        status.textContent = "";
      }, 800);

    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };

  checkSession();
})();

// Customer registration interface
(() => {
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const toggle = document.getElementById("registerToggle");
  const status = document.getElementById("registerStatus");
  const heading = document.querySelector("#loginModal h2");

  function showLogin() {
    loginForm.hidden = false;
    registerForm.hidden = true;
    toggle.hidden = false;

    if (heading) heading.textContent = "Welcome Back";
  }

  document.getElementById("showRegister").onclick = () => {
    loginForm.hidden = true;
    toggle.hidden = true;
    registerForm.hidden = false;
    status.textContent = "";

    if (heading) heading.textContent = "Create Account";
  };

  document.getElementById("showLogin").onclick = showLogin;

  registerForm.onsubmit = async event => {
    event.preventDefault();

    const name = document.getElementById("registerName").value.trim();
    const username = document.getElementById("registerUsername").value.trim();
    const password = document.getElementById("registerPassword").value;
    const confirm = document.getElementById("confirmPassword").value;

    const submit = registerForm.querySelector('button[type="submit"]');

    if (password !== confirm) {
      status.textContent = "Passwords do not match.";
      return;
    }

    status.textContent = "Creating account...";
    submit.disabled = true;

    try {
      const response = await fetch("/api/customer/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
    name,
    email: username,
    password,
    marketingConsent: document.getElementById("marketingConsent").checked
})
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Registration failed.");
      }

      registerForm.reset();
      showLogin();

      document.getElementById("username").value = username;
      document.getElementById("password").value = "";

      document.getElementById("loginStatus").textContent =
        "Account created successfully. Please sign in.";

    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };

  document.getElementById("loginModal")
    .addEventListener("close", showLogin);
})();

// Customer account dashboard
(() => {
  const brand = document.getElementById("brand");
  const loginModal = document.getElementById("loginModal");

  const dashboard = document.createElement("dialog");
  dashboard.id = "accountModal";

  dashboard.innerHTML = `
    <div class="account-header">
      <h2>My Account</h2>
      <button type="button" id="closeAccount">×</button>
    </div>

    <div class="account-profile">
      <h3 id="accountName"></h3>
      <p id="accountUsername"></p>
      <small id="accountId"></small>
    </div>

    <h3>My Game Accounts</h3>
    <div id="linkedGameAccounts"></div>

    <p id="accountStatus" role="status"></p>

    <button type="button" id="customerLogout">
      Logout
    </button>
  `;

  document.body.appendChild(dashboard);

  async function getCustomer() {
    const response = await fetch("/api/customer/session", {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Unable to check session.");
    }

    const data = await response.json();

    return data.authenticated ? data.customer : null;
  }

  brand.addEventListener("click", async event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    try {
      const customer = await getCustomer();

      if (!customer) {
        if (!loginModal.open) loginModal.showModal();
        return;
      }

      if (loginModal.open) loginModal.close();

      document.getElementById("accountName").textContent =
        "Welcome, " + customer.name;

      document.getElementById("accountUsername").textContent =
        "Username: " + customer.username;

      document.getElementById("accountId").textContent =
        "Customer ID: " + customer.id;

      const games = document.getElementById("linkedGameAccounts");

      games.replaceChildren();

      if (!customer.gameAccounts?.length) {
        games.textContent = "No game accounts linked yet.";
      } else {
        for (const game of customer.gameAccounts) {
          const item = document.createElement("div");
          item.className = "linked-game";

          item.textContent =
            (game.gameName || game.gameId || "Game") +
            " — " + (game.username || "");

          games.appendChild(item);
        }
      }

      if (!dashboard.open) dashboard.showModal();

    } catch (error) {
      alert(error.message);
    }
  }, true);

  document.getElementById("closeAccount").onclick = () => {
    dashboard.close();
  };

  document.getElementById("customerLogout").onclick = async () => {
    const status = document.getElementById("accountStatus");

    try {
      const response = await fetch("/api/customer/logout", {
        method: "POST"
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error("Logout failed.");
      }

      dashboard.close();
      window.location.reload();

    } catch (error) {
      status.textContent = error.message;
    }
  };
})();


document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !$("chat").hidden) {
        loadChatMessages();
    }
});

// Homepage animation accessibility

function initializeAnimationControls() {
    const button = document.getElementById("animationToggle");

    if (!button) return;

    const motionPreference = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );

    let paused = motionPreference.matches;

    function applyState() {
        document.body.classList.toggle(
            "animations-paused", paused
        );

        button.textContent = paused
            ? "Resume animations"
            : "Pause animations";

        button.setAttribute("aria-pressed", String(paused));

        if (paused) {
            cancelAnimationFrame(winnerFireworksFrame);

            const canvas =
                document.getElementById("winnerFireworks");

            if (canvas) {
                const ctx = canvas.getContext("2d");

                if (ctx) {
                    ctx.clearRect(
                        0, 0, canvas.width, canvas.height
                    );
                }
            }
        }
    }

    button.addEventListener("click", () => {
        paused = !paused;
        applyState();
    });

    document.addEventListener("visibilitychange", () => {
        document.body.classList.toggle(
            "page-inactive", document.hidden
        );
    });

    applyState();
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeAnimationControls
    );
} else {
    initializeAnimationControls();
}
