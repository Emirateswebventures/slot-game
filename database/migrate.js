const fs = require("fs");
const path = require("path");
const pool = require("./pool");

function readJSON(name) {
    return JSON.parse(
        fs.readFileSync(
            path.join(__dirname, "../data", name + ".json"),
            "utf8"
        )
    );
}

async function migrate() {
    const client = await pool.connect();

    try {
        const customers = readJSON("customers");
        const conversations = readJSON("conversations");
        const settings = readJSON("settings");

        await client.query("BEGIN");

        const tables = [
            "customers", "games", "game_accounts",
            "conversations", "messages", "settings"
        ];

        for (const table of tables) {
            const result = await client.query(
                `SELECT COUNT(*) FROM ${table}`
            );

            if (Number(result.rows[0].count) !== 0) {
                throw new Error("Table is not empty: " + table);
            }
        }

        for (const c of customers) {
            await client.query(`
                INSERT INTO customers (
                    id, name, username, password_hash,
                    email, email_verified, marketing_consent,
                    marketing_consent_at, status, telegram_id,
                    created_at, updated_at
                ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12
                )
            `, [
                c.id, c.name, c.username, c.passwordHash,
                c.email ?? null,
                c.emailVerified ?? false,
                c.marketingConsent ?? false,
                c.marketingConsentAt ?? null,
                c.status,
                c.telegramId ?? null,
                c.createdAt,
                c.updatedAt || c.createdAt
            ]);

            for (const a of c.gameAccounts || []) {
                await client.query(`
                    INSERT INTO game_accounts (
                        id, customer_id, game_id,
                        game_name, username, linked_at
                    ) VALUES ($1,$2,$3,$4,$5,$6)
                `, [
                    a.id, c.id, a.gameId,
                    a.gameName, a.username,
                    a.linkedAt ?? null
                ]);
            }
        }

        for (const [index, g] of settings.games.entries()) {
            await client.query(`
                INSERT INTO games (
                    id, name, image, player,
                    agent, enabled, sort_order
                ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            `, [
                g.id, g.name, g.image, g.player,
                g.agent, g.enabled, index
            ]);
        }

        for (const c of conversations) {
            await client.query(`
                INSERT INTO conversations (
                    id, created_at, updated_at
                ) VALUES ($1,$2,$3)
            `, [
                c.id, c.createdAt,
                c.updatedAt || c.createdAt
            ]);

            for (const m of c.messages || []) {
                await client.query(`
                    INSERT INTO messages (
                        id, conversation_id, sender,
                        text, created_at, read
                    ) VALUES ($1,$2,$3,$4,$5,$6)
                `, [
                    m.id, c.id, m.sender,
                    m.text, m.createdAt,
                    m.read ?? false
                ]);
            }
        }

        for (const [key, value] of Object.entries(settings)) {
            if (key === "games") continue;

            await client.query(
                "INSERT INTO settings (key, value) VALUES ($1,$2::jsonb)",
                [key, JSON.stringify(value)]
            );
        }

        await client.query("COMMIT");
        console.log("Migration completed successfully!");

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Migration rolled back:", error.message);
        process.exitCode = 1;
    } finally {
        client.release();
    }
}

migrate()
    .catch(error => {
        console.error("Migration failed:", error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
