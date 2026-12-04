
require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const PgSessionStore = require("connect-pg-simple")(session);
const sessionPool = require("./database/pool");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const sharp = require("sharp");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";

// Admin credentials

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (
    !ADMIN_USERNAME ||
    !ADMIN_PASSWORD ||
    ADMIN_PASSWORD.length < 12 ||
    ADMIN_PASSWORD === "YOUR_PRIVATE_PASSWORD" ||
    !SESSION_SECRET ||
    !/^[a-f0-9]{64}$/.test(SESSION_SECRET)
) {
    console.error("Invalid admin configuration in .env");
    process.exit(1);
}

const passwordHash = bcrypt.hashSync(ADMIN_PASSWORD, 12);

// Security configuration

app.disable("x-powered-by");

if (IS_PRODUCTION) {
    app.set("trust proxy", "loopback");
}

app.use(helmet({
    strictTransportSecurity: IS_PRODUCTION
        ? {
            maxAge: 31536000,
            includeSubDomains: false
        }
        : false,

    contentSecurityPolicy: {
        directives: {
            "upgrade-insecure-requests": IS_PRODUCTION ? [] : null
        }
    }
}));

// Cross-site request protection

app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        return next();
    }

    const fetchSite = req.get("Sec-Fetch-Site");
    const origin = req.get("Origin");

    const expectedOrigin = IS_PRODUCTION
        ? process.env.PUBLIC_ORIGIN
        : req.protocol + "://" + req.get("host");

    if (
        fetchSite === "cross-site" ||
        (origin && origin !== expectedOrigin) ||
        (IS_PRODUCTION && !expectedOrigin)
    ) {
        return res.status(403).json({
            success: false,
            message: "Request origin not allowed."
        });
    }

    next();
});

app.use(express.json({ limit: "100kb" }));

// Session configuration

function createSession(name) {
    const tableName = name === "slotsroom.admin.sid"
        ? "admin_sessions"
        : "customer_sessions";

    const store = new PgSessionStore({
        pool: sessionPool,
        tableName,
        createTableIfMissing: false,
        pruneSessionInterval: 900
    });

    return session({
        name,
        store,
        secret: SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: "strict",
            secure: IS_PRODUCTION,
            maxAge: 2 * 60 * 60 * 1000
        }
    });
}

const adminSession = createSession("slotsroom.admin.sid");
const customerSession = createSession("slotsroom.customer.sid");

app.use((req, res, next) => {
    const isAdminRoute =
        req.path === "/admin" ||
        req.path.startsWith("/admin/") ||
        req.path === "/api/admin" ||
        req.path.startsWith("/api/admin/");

    return (isAdminRoute ? adminSession : customerSession)(
        req, res, next
    );
});

// Login protection

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Try again later."
    }
});

// Project directories

const publicPath = path.join(__dirname, "public");
const adminPath = path.join(__dirname, "admin");
const dataPath = path.join(__dirname, "data");
const settingsPath = path.join(dataPath, "settings.json");

if (!fs.existsSync(dataPath)) {
    fs.mkdirSync(dataPath, { recursive: true });
}

// Settings storage

const { readSettings, saveSettings } = require("./database/settings");

// URL validation

function validUrl(value, allowEmpty = false) {
    if (allowEmpty && value === "") return true;

    if (
        typeof value !== "string" ||
        value.length > 2048
    ) return false;

    try {
        const url = new URL(value);

        return (
            ["https:", "http:"].includes(url.protocol) &&
            !url.username &&
            !url.password
        );
    } catch {
        return false;
    }
}

// Admin authentication

function requireAdmin(req, res, next) {
    if (req.session.isAdmin !== true) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized"
        });
    }

    res.set("Cache-Control", "no-store");
    next();
}

// Admin login

app.post("/api/admin/login", loginLimiter, async (req, res) => {

    const { username, password } = req.body || {};

    if (
        typeof username !== "string" ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            success: false,
            message: "Username and password required"
        });
    }

    const validPassword = await bcrypt.compare(
        password,
        passwordHash
    );

    if (username !== ADMIN_USERNAME || !validPassword) {
        return res.status(401).json({
            success: false,
            message: "Invalid username or password"
        });
    }

    req.session.regenerate(err => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "Login failed"
            });
        }

        req.session.isAdmin = true;

        req.session.save(err => {
            if (err) {
                return res.status(500).json({
                    success: false,
                    message: "Session failed"
                });
            }

            res.json({
                success: true,
                message: "Login successful"
            });
        });
    });
});

// Check login session

app.get("/api/admin/session", (req, res) => {
    res.set("Cache-Control", "no-store");

    res.json({
        authenticated: req.session.isAdmin === true
    });
});

// Admin logout

app.post("/api/admin/logout", requireAdmin, (req, res) => {

    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({
                success: false
            });
        }

        res.clearCookie("slotsroom.admin.sid");

        res.json({
            success: true,
            message: "Logged out"
        });
    });
});

// Admin dashboard

app.get("/api/admin/dashboard", requireAdmin, (req, res) => {
    res.json({
        success: true,
        message: "Welcome to Slots Room Admin"
    });
});

// Read saved admin settings

app.get("/api/admin/settings", requireAdmin, async (req, res) => {

    try {
        res.json({
            success: true,
            settings: await readSettings()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to load settings"
        });
    }
});

const {
    DEFAULT_HOMEPAGE,
    validateHomepage
} = require("./database/homepage");

// Save admin settings

app.put("/api/admin/settings", requireAdmin, async (req, res) => {

    try {
        const current = await readSettings();
        const incoming = req.body;

        if (
    !incoming ||
    !Array.isArray(incoming.games) ||
    incoming.games.length > 500
) {
    return res.status(400).json({
        success: false,
        message: "Invalid game settings"
    });
}


const usedIds = new Set();

const updatedGames = incoming.games.map(game => {

    if (
        !game ||
        typeof game.id !== "string" ||
        !/^[a-z0-9-]{1,80}$/.test(game.id) ||
        usedIds.has(game.id) ||
        typeof game.name !== "string" ||
        !game.name.trim() ||
        game.name.length > 100 ||
        typeof game.image !== "string" ||
        !/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(game.image) ||
        !validUrl(game.player) ||
        !validUrl(game.agent) ||
        typeof game.enabled !== "boolean"
    ) {
        throw new Error("Invalid game information");
    }

    usedIds.add(game.id);

    return {
        id: game.id,
        name: game.name.trim(),
        image: game.image,
        player: game.player,
        agent: game.agent,
        enabled: game.enabled
    };
});

        const social = incoming.social;

        if (
            !social ||
            !validUrl(social.facebook, true) ||
            !validUrl(social.telegram, true) ||
            !validUrl(social.whatsapp, true)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid social media URLs"
            });
        }

        const support = incoming.support;

        if (
            !support ||
            typeof support.enabled !== "boolean" ||
            typeof support.welcomeMessage !== "string" ||
            support.welcomeMessage.length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid support settings"
            });
        }

        let homepage;

        try {
            homepage = validateHomepage(
                incoming.homepage === undefined
                    ? (current.homepage || DEFAULT_HOMEPAGE)
                    : incoming.homepage
            );
        } catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        const updatedSettings = {
            ...current,
            homepage,
            games: updatedGames,
            social: {
                facebook: social.facebook,
                telegram: social.telegram,
                whatsapp: social.whatsapp
            },
            support: {
                enabled: support.enabled,
                welcomeMessage: support.welcomeMessage
            }
        };

        await saveSettings(updatedSettings);

        res.json({
            success: true,
            message: "Settings saved successfully",
            settings: updatedSettings
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Unable to save settings"
        });
    }
});

// Game logo upload configuration

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        const allowed = [
            "image/png",
            "image/jpeg",
            "image/webp"
        ];

        if (!allowed.includes(file.mimetype)) {
            return callback(
                new Error("Unsupported image format")
            );
        }

        callback(null, true);
    }
});

// Protected game logo upload API

app.post(
    "/api/admin/upload-logo",
    requireAdmin,
    (req, res) => {

        upload.single("logo")(req, res, async error => {

            if (error || !req.file) {
                return res.status(400).json({
                    success: false,
                    message: "Upload a PNG, JPG or WebP image under 5 MB."
                });
            }

            try {
                const filename =
                    "game-" + crypto.randomUUID() + ".webp";

                const imageDirectory =
                    path.join(publicPath, "images");

                fs.mkdirSync(imageDirectory, {
                    recursive: true
                });

                await sharp(req.file.buffer, {
                    limitInputPixels: 25000000
                })
                    .resize(400, 400, {
                        fit: "contain",
                        background: {
                            r: 0,
                            g: 0,
                            b: 0,
                            alpha: 0
                        }
                    })
                    .webp({ quality: 90 })
                    .toFile(
                        path.join(imageDirectory, filename)
                    );

                res.json({
                    success: true,
                    image: filename,
                    message: "Logo uploaded successfully"
                });

            } catch (error) {
                res.status(400).json({
                    success: false,
                    message: "Unable to process image"
                });
            }
        });
    }
);
// Customer conversation storage

const {
    getMessages,
    addMessage,
    listConversations,
    conversationExists,
    markConversationRead,
    markCustomerMessagesRead,
    getConversationSnapshot
} = require("./database/support");

async function readSupportCustomers() {
    const { listCustomers } = require("./database/customers");
    return await listCustomers();
}

function getSupportCustomer(conversationId, customers) {
    const customer = customers.find(
        c => "customer-" + c.id === conversationId
    );

    if (!customer) return null;

    return {
        id: customer.id,
        name: customer.name,
        username: customer.username,
        status: customer.status,
        gameAccounts: (customer.gameAccounts || []).map(
            account => ({
                gameName: account.gameName,
                username: account.username
            })
        )
    };
}

function getConversationId(req, create = true) {
    if (req.session.customerId) {
        return "customer-" + req.session.customerId;
    }

    if (!req.session.conversationId && create) {
        req.session.conversationId =
            require("crypto").randomUUID();
    }

    return req.session.conversationId;
}

app.use("/api/support/messages", async (req, res, next) => {
    try {
        res.set("Cache-Control", "no-store");

        if (req.session.customerId) {
            const { findCustomerById } = require("./database/customers");
        const customer = await findCustomerById(req.session.customerId);

            if (!customer || customer.status !== "active") {
                return res.status(403).json({
                    error: "Your account is unavailable. Please contact support."
                });
            }
        }

        next();

    } catch (error) {
        console.error("Support validation error:", error);

        res.status(500).json({
            error: "Unable to validate customer account."
        });
    }
});

const supportMessageLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many messages. Please wait a moment."
    }
});

app.post("/api/support/messages", supportMessageLimiter, async (req, res) => {
    try {
        const settings = await readSettings();

        if (!settings.support.enabled) {
            return res.status(403).json({
                error: "Support is currently unavailable"
            });
        }

        const message = req.body?.message;

        if (
            typeof message !== "string" ||
            !message.trim() ||
            message.length > 2000
        ) {
            return res.status(400).json({
                error: "Invalid message"
            });
        }

        const id = getConversationId(req);

        await addMessage(id, {
            id: crypto.randomUUID(),
            sender: "customer",
            text: message.trim(),
            createdAt: new Date().toISOString(),
            read: false
        });

        res.json({ success: true });

    } catch (error) {
        console.error("Support error:", error);

        res.status(500).json({
            error: "Unable to send message"
        });
    }
});

const {
    receiveAttachment,
    validateAttachment
} = require("./routes/supportAttachments");

const attachmentLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many uploads. Please wait a moment."
    }
});

async function sendSupportAttachment(req, res, sender) {
    try {
        const message = req.body?.message || "";

        if (
            typeof message !== "string" ||
            message.length > 2000
        ) {
            return res.status(400).json({
                success: false,
                error: "Invalid message."
            });
        }

        let conversationId;

        if (sender === "customer") {
            const settings = await readSettings();

            if (!settings.support.enabled) {
                return res.status(403).json({
                    success: false,
                    error: "Support is currently unavailable."
                });
            }

            conversationId = getConversationId(req);
        } else {
            conversationId = req.params.id;

            if (!await conversationExists(conversationId)) {
                return res.status(404).json({
                    success: false,
                    error: "Conversation not found."
                });
            }
        }

        let attachment;

        try {

attachment = await validateAttachment(req.file);
        } catch (error) {
            if (error.code === "ATTACHMENT_SCANNER_UNAVAILABLE") {
                return res.status(503).json({
                    success: false,
                    error: "File uploads are temporarily unavailable. Please try again later."
                });
            }

            if (error.code === "ATTACHMENT_SECURITY_REJECTED") {
                return res.status(400).json({
                    success: false,
                    error: "Attachment rejected for security reasons."
                });
            }

            return res.status(400).json({
                success: false,
                error: "Invalid or unsupported attachment."
            });
        }


        await addMessage(conversationId, {
            id: crypto.randomUUID(),
            sender,
            text: message.trim() || "Sent an attachment",
            createdAt: new Date().toISOString(),
            read: false
        }, attachment);

        res.json({
            success: true,
            message: "Attachment sent successfully."
        });

    } catch (error) {
        console.error("Attachment upload failed:", error.code);

        res.status(500).json({
            success: false,
            error: "Unable to send attachment."
        });
    }
}

app.post(
    "/api/support/messages/attachment",
    attachmentLimiter,
    receiveAttachment,
    (req, res) => sendSupportAttachment(req, res, "customer")
);

app.post(
    "/api/admin/conversations/:id/attachment",
    requireAdmin,
    attachmentLimiter,
    receiveAttachment,
    (req, res) => sendSupportAttachment(req, res, "admin")
);


async function downloadSupportAttachment(req, res, isAdmin) {
    try {
        const attachmentId = req.params.attachmentId;

        if (!/^[a-f0-9-]{36}$/i.test(attachmentId)) {
            return res.status(404).end();
        }

        const conversationId = isAdmin
            ? req.params.id
            : getConversationId(req, false);

        if (!conversationId) {
            return res.status(404).end();
        }

        const result = await sessionPool.query(`
            SELECT
                a.original_name,
                a.mime_type,
                a.file_data
            FROM message_attachments a
            INNER JOIN messages m
                ON m.id = a.message_id
            WHERE a.id = $1
            AND m.conversation_id = $2
        `, [attachmentId, conversationId]);

        if (!result.rowCount) {
            return res.status(404).end();
        }

        const attachment = result.rows[0];

        res.set({
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox"
        });

        const preview =
            req.query.preview === "1" &&
            attachment.mime_type.startsWith("image/");

        if (preview) {
            res.type(attachment.mime_type);
        } else {
            res.attachment(attachment.original_name);
            res.type("application/octet-stream");
        }

        res.send(attachment.file_data);

    } catch (error) {
        console.error("Attachment download failed:", error.code);

        res.status(500).json({
            success: false,
            error: "Unable to retrieve attachment."
        });
    }
}

app.get(
    "/api/support/messages/attachments/:attachmentId",
    (req, res) => downloadSupportAttachment(req, res, false)
);

app.get(
    "/api/admin/conversations/:id/attachments/:attachmentId",
    requireAdmin,
    (req, res) => downloadSupportAttachment(req, res, true)
);

app.post("/api/support/messages/read", async (req, res) => {
    try {
        const messageIds = req.body?.messageIds;

        if (
            !Array.isArray(messageIds) ||
            messageIds.length > 500 ||
            messageIds.some(id =>
                typeof id !== "string" ||
                id.length < 1 ||
                id.length > 100
            )
        ) {
            return res.status(400).json({
                error: "Invalid message IDs."
            });
        }

        const id = getConversationId(req, false);

        if (!id) {
            return res.json({
                success: true,
                markedRead: 0
            });
        }

        const markedRead = await markCustomerMessagesRead(
            id,
            messageIds
        );

        res.json({
            success: true,
            markedRead
        });

    } catch (error) {
        console.error("Customer read status error:", error);

        res.status(500).json({
            error: "Unable to update read status."
        });
    }
});

app.get("/api/support/messages", async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const id = getConversationId(req, false);

        if (!id) {
            return res.json({ messages: [] });
        }

        if (req.query.optimized !== "1") {
            return res.json({
                messages: await getMessages(id)
            });
        }

        const knownRevision =
            typeof req.query.revision === "string" &&
            /^[0-9]{1,19}$/.test(req.query.revision) &&
            req.query.conversation === id
                ? req.query.revision
                : null;

        const snapshot = await getConversationSnapshot(
            id,
            knownRevision
        );

        res.json({
            conversation: id,
            ...snapshot
        });

    } catch (error) {
        console.error("Support retrieval error:", error);

        res.status(500).json({
            error: "Unable to load messages"
        });
    }
});

app.get("/api/admin/inbox", requireAdmin, async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const {
            listConversationSummaries,
            listUnreadCustomerMessages,
            countConversations,
            countUnreadCustomerMessages
        } =
            require("./database/support");

        const { listSupportCustomers } =
            require("./database/customers");

        const pageSize = 25;
        const requestedPage = Number(req.query.page || 1);

        if (!Number.isSafeInteger(requestedPage) ||
            requestedPage < 1) {
            return res.status(400).json({
                error: "Invalid page number."
            });
        }

        const filter = req.query.filter || "all";

        if (!["all", "unread", "important"].includes(filter)) {
            return res.status(400).json({
                error: "Invalid conversation filter."
            });
        }

        const total = await countConversations(filter);
        const totalPages = Math.max(
            1, Math.ceil(total / pageSize)
        );

        const page = Math.min(requestedPage, totalPages);
        const offset = (page - 1) * pageSize;

        const [
            summaries,
            customers,
            unreadMessages,
            totalUnread
        ] = await Promise.all([
            listConversationSummaries(pageSize, offset, filter),
            listSupportCustomers(),
            listUnreadCustomerMessages(),
            countUnreadCustomerMessages()
        ]);

        const customerMap = new Map(
            customers.map(customer => [
                "customer-" + customer.id,
                customer
            ])
        );

        const conversations = summaries.map(summary => ({
            ...summary,
            customer: customerMap.get(summary.id) || null
        }));

        res.json({
            success: true,
            conversations,
            unreadMessages,
            totalUnread,
            filter,
            pagination: {
                page,
                pageSize,
                total,
                totalPages,
                hasPrevious: page > 1,
                hasNext: page < totalPages
            }
        });

    } catch (error) {
        console.error("Optimized inbox error:", error);

        res.status(500).json({
            error: "Unable to load inbox"
        });
    }
});

// Admin support message management

app.delete("/api/admin/inbox/:id/messages/:messageId",
    requireAdmin, async (req, res) => {
    try {
        const { deleteSupportMessage } =
            require("./database/support");

        const deleted = await deleteSupportMessage(
            req.params.id,
            req.params.messageId
        );

        if (!deleted) {
            return res.status(404).json({
                error: "Message not found."
            });
        }

        res.json({
            success: true,
            message: "Message deleted."
        });
    } catch (error) {
        console.error("Message deletion error:", error);
        res.status(500).json({
            error: "Unable to delete message."
        });
    }
});

app.delete("/api/admin/inbox/:id",
    requireAdmin, async (req, res) => {
    try {
        const { deleteSupportConversation } =
            require("./database/support");

        const deleted = await deleteSupportConversation(
            req.params.id
        );

        if (!deleted) {
            return res.status(404).json({
                error: "Conversation not found."
            });
        }

        res.json({
            success: true,
            message: "Conversation deleted."
        });
    } catch (error) {
        console.error("Conversation deletion error:", error);
        res.status(500).json({
            error: "Unable to delete conversation."
        });
    }
});

app.patch("/api/admin/inbox/:id/important",
    requireAdmin, async (req, res) => {
    try {
        if (typeof req.body?.important !== "boolean") {
            return res.status(400).json({
                error: "Invalid important status."
            });
        }

        const { setConversationImportant } =
            require("./database/support");

        const conversation = await setConversationImportant(
            req.params.id,
            req.body.important
        );

        if (!conversation) {
            return res.status(404).json({
                error: "Conversation not found."
            });
        }

        res.json({
            success: true,
            conversation
        });
    } catch (error) {
        console.error("Important status error:", error);
        res.status(500).json({
            error: "Unable to update important status."
        });
    }
});

app.get("/api/admin/inbox/:id", requireAdmin, async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const id = req.params.id;

        if (!await conversationExists(id)) {
            return res.status(404).json({
                error: "Conversation not found"
            });
        }

        const knownRevision =
            typeof req.query.revision === "string" &&
            /^[0-9]{1,19}$/.test(req.query.revision)
                ? req.query.revision
                : null;

        const snapshot = await getConversationSnapshot(
            id,
            knownRevision
        );

        let customer = null;

        if (id.startsWith("customer-")) {
            const { findCustomerById } =
                require("./database/customers");

            const record = await findCustomerById(
                id.slice("customer-".length)
            );

            if (record) {
                customer = getSupportCustomer(id, [record]);
            }
        }

        res.json({
            success: true,
            conversation: id,
            customer,
            ...snapshot
        });

    } catch (error) {
        console.error("Inbox detail error:", error);

        res.status(500).json({
            error: "Unable to load conversation"
        });
    }
});

app.get("/api/admin/conversations", requireAdmin, async (req, res) => {
    try {
        res.set("Cache-Control", "no-store");

        const conversations = await listConversations();

        const customers = await readSupportCustomers();

        const result = conversations.map(conversation => ({
            ...conversation,
            customer: getSupportCustomer(
                conversation.id,
                customers
            ),
            unreadCount: conversation.messages.filter(
                message =>
                    message.sender === "customer" &&
                    !message.read
            ).length
        }));

        result.sort((a, b) =>
            new Date(b.updatedAt) - new Date(a.updatedAt)
        );

        res.json({
            success: true,
            conversations: result
        });

    } catch (error) {
        console.error("Admin inbox error:", error);

        res.status(500).json({
            error: "Unable to load conversations"
        });
    }
});
app.post("/api/admin/conversations/:id/reply", requireAdmin, async (req, res) => {
    try {
        const message = req.body?.message;

        if (
            typeof message !== "string" ||
            !message.trim() ||
            message.length > 2000
        ) {
            return res.status(400).json({
                error: "Invalid message"
            });
        }

        if (!await conversationExists(req.params.id)) {
            return res.status(404).json({
                error: "Conversation not found"
            });
        }

        await addMessage(req.params.id, {
            id: crypto.randomUUID(),
            sender: "admin",
            text: message.trim(),
            createdAt: new Date().toISOString(),
            read: false
        });

        res.json({ success: true });

    } catch (error) {
        console.error("Reply error:", error);

        res.status(500).json({
            error: "Unable to send reply"
        });
    }
});
app.post("/api/admin/conversations/:id/read", requireAdmin, async (req, res) => {
    try {
        if (!await conversationExists(req.params.id)) {
            return res.status(404).json({
                error: "Conversation not found"
            });
        }

        const messageIds = req.body?.messageIds;

        if (
            !Array.isArray(messageIds) ||
            messageIds.length > 500 ||
            messageIds.some(id =>
                typeof id !== "string" ||
                id.length < 1 ||
                id.length > 100
            )
        ) {
            return res.status(400).json({
                error: "Invalid message IDs."
            });
        }

        const { markAdminMessagesRead } =
            require("./database/support");

        const markedRead = await markAdminMessagesRead(
            req.params.id,
            messageIds
        );

        res.json({
            success: true,
            markedRead
        });

    } catch (error) {
        console.error("Read status error:", error);

        res.status(500).json({
            error: "Unable to update read status"
        });
    }
});
// Public website settings

app.get("/api/settings", async (req, res) => {

    try {
        const settings = await readSettings();

        res.set("Cache-Control", "no-store");

        res.json({
            websiteName: settings.websiteName,
            games: settings.games
                .filter(game => game.enabled)
                .map(game => ({
                    id: game.id,
                    name: game.name,
                    image: game.image,
                    player: game.player,
                    agent: game.agent
                })),
            homepage: (() => {
                const homepage = validateHomepage(
                    settings.homepage || DEFAULT_HOMEPAGE
                );

                return {
                    ...homepage,
                    winners: homepage.winnersEnabled
                        ? homepage.winners.slice(0, homepage.winnerCount)
                        : []
                };
            })(),
            social: settings.social,
            support: settings.support
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to load website settings"
        });
    }
});

// Admin dashboard files

app.use("/admin", express.static(adminPath));

// Main website files

app.use(express.static(publicPath));

// Server health check

app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        project: "Slots Room"
    });
});

// Start server

app.use("/api/admin/customers", requireAdmin, require("./routes/adminCustomers"));

app.use("/api/customer", require("./routes/customers"));

app.listen(PORT, "127.0.0.1", () => {
    console.log("================================");
    console.log("Slots Room server is running");
    console.log(`Website: http://127.0.0.1:${PORT}`);
    console.log(`Admin: http://127.0.0.1:${PORT}/admin/`);
    console.log("Admin authentication enabled");
    console.log("Settings API enabled");
    console.log("================================");
});
