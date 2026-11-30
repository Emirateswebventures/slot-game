const fs = require("fs");
const pool = require("./pool");

async function migrate() {
    const conversations = JSON.parse(
        fs.readFileSync("data/conversations.json", "utf8")
    );

    const client = await pool.connect();

    let conversationCount = 0;
    let messageCount = 0;

    try {
        await client.query("BEGIN");

        for (const conversation of conversations) {
            await client.query(`
                INSERT INTO conversations (
                    id, created_at, updated_at
                )
                VALUES ($1, $2, $3)
                ON CONFLICT (id) DO NOTHING
            `, [
                conversation.id,
                conversation.createdAt,
                conversation.updatedAt || conversation.createdAt
            ]);

            conversationCount++;

            for (const message of conversation.messages || []) {
                await client.query(`
                    INSERT INTO messages (
                        id,
                        conversation_id,
                        sender,
                        text,
                        created_at,
                        read
                    )
                    VALUES ($1, $2, $3, $4, $5, $6)
                    ON CONFLICT (id) DO NOTHING
                `, [
                    message.id,
                    conversation.id,
                    message.sender,
                    message.text,
                    message.createdAt,
                    message.read === true
                ]);

                messageCount++;
            }
        }

        await client.query("COMMIT");

        console.log("Migration: PASS");
        console.log("Conversations processed:", conversationCount);
        console.log("Messages processed:", messageCount);

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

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
