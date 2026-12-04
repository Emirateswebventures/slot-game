const pool = require("./pool");

async function getMessages(conversationId) {
    const result = await pool.query(`
        SELECT
            id,
            sender,
            text,
            created_at AS "createdAt",
            read,
        COALESCE((
    SELECT jsonb_agg(
        jsonb_build_object(
            'id', a.id,
            'name', a.original_name,
            'mimeType', a.mime_type,
            'size', a.file_size
        ) ORDER BY a.created_at, a.id
    )
    FROM message_attachments a
    WHERE a.message_id = messages.id
), '[]'::jsonb) AS attachments
        FROM messages
        WHERE conversation_id = $1
        ORDER BY created_at ASC, id ASC
    `, [conversationId]);

    return result.rows;
}

async function addMessage(conversationId, message, attachment = null) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        await client.query(`
            INSERT INTO conversations (id)
            VALUES ($1)
            ON CONFLICT (id) DO NOTHING
        `, [conversationId]);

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
        `, [
            message.id,
            conversationId,
            message.sender,
            message.text,
            message.createdAt || new Date(),
            message.read === true
        ]);

        await client.query(`
            UPDATE conversations
            SET updated_at = GREATEST(updated_at, $2)
            WHERE id = $1
        `, [
            conversationId,
            message.createdAt || new Date()
        ]);

        if (attachment) {
            await client.query(`
                INSERT INTO message_attachments (
                    id,
                    message_id,
                    original_name,
                    mime_type,
                    file_size,
                    file_data
                )
                VALUES ($1, $2, $3, $4, $5, $6)
            `, [
                attachment.id,
                message.id,
                attachment.originalName,
                attachment.mimeType,
                attachment.buffer.length,
                attachment.buffer
            ]);
        }

        await client.query("COMMIT");

        return message;

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}

async function listConversations() {
    const result = await pool.query(`
        SELECT
            c.id,
            c.created_at AS "createdAt",
            c.updated_at AS "updatedAt",
            COALESCE(
                jsonb_agg(
                    jsonb_build_object(
                        'id', m.id,
                        'sender', m.sender,
                        'text', m.text,
                        'createdAt', m.created_at,
                        'read', m.read
                    )
                    ORDER BY m.created_at, m.id
                ) FILTER (WHERE m.id IS NOT NULL),
                '[]'::jsonb
            ) AS messages,
            COUNT(m.id) FILTER (
                WHERE m.sender = 'customer'
                AND m.read = false
            )::integer AS "unreadCount"
        FROM conversations c
        LEFT JOIN messages m
            ON m.conversation_id = c.id
        GROUP BY c.id
        ORDER BY c.updated_at DESC
    `);

    return result.rows;
}

async function conversationExists(id) {
    const result = await pool.query(
        "SELECT id FROM conversations WHERE id = $1",
        [id]
    );

    return result.rowCount > 0;
}

async function markConversationRead(id) {
    await pool.query(`
        UPDATE messages
        SET read = true
        WHERE conversation_id = $1
        AND sender = 'customer'
        AND read = false
    `, [id]);
}

async function markCustomerMessagesRead(conversationId, messageIds) {
    if (!Array.isArray(messageIds) || !messageIds.length) {
        return 0;
    }

    const result = await pool.query(`
        UPDATE messages
        SET read = true
        WHERE conversation_id = $1
        AND sender = 'admin'
        AND read = false
        AND id = ANY($2::text[])
    `, [conversationId, messageIds]);

    return result.rowCount;
}

async function getConversationSnapshot(id, knownRevision) {
    const client = await pool.connect();

    try {
        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const result = await client.query(`
            SELECT revision::text AS revision
            FROM conversations
            WHERE id = $1
        `, [id]);

        const revision = result.rows[0]?.revision || "0";

        if (knownRevision === revision) {
            await client.query("COMMIT");

            return {
                revision,
                unchanged: true
            };
        }

        const messages = await client.query(`
            SELECT
                id,
                sender,
                text,
                created_at AS "createdAt",
                read,
            COALESCE((
    SELECT jsonb_agg(
        jsonb_build_object(
            'id', a.id,
            'name', a.original_name,
            'mimeType', a.mime_type,
            'size', a.file_size
        ) ORDER BY a.created_at, a.id
    )
    FROM message_attachments a
    WHERE a.message_id = messages.id
), '[]'::jsonb) AS attachments
            FROM messages
            WHERE conversation_id = $1
            ORDER BY created_at ASC, id ASC
        `, [id]);

        await client.query("COMMIT");

        return {
            revision,
            unchanged: false,
            messages: messages.rows
        };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}

async function listConversationSummaries(limit = null, offset = 0, filter = 'all') {
    if (limit !== null &&
        (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
        throw new Error("Invalid pagination limit");
    }

    if (!Number.isSafeInteger(offset) || offset < 0) {
        throw new Error("Invalid pagination offset");
    }

    const result = await pool.query(`
        SELECT
            c.id,
            c.created_at AS "createdAt",
            c.updated_at AS "updatedAt",
            c.revision::text AS revision,
            c.important,
            latest.message AS "lastMessage",
            (
                SELECT COUNT(*)::integer
                FROM messages m
                WHERE m.conversation_id = c.id
                AND m.sender = 'customer'
                AND m.read = false
            ) AS "unreadCount"
        FROM conversations c
        LEFT JOIN LATERAL (
            SELECT jsonb_build_object(
                'id', m.id,
                'sender', m.sender,
                'text', LEFT(m.text, 120),
                'createdAt', m.created_at,
                'read', m.read
            ) AS message
            FROM messages m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC, m.id DESC
            LIMIT 1
        ) latest ON true
        WHERE (
            $3 = 'all'
            OR ($3 = 'important' AND c.important = true)
            OR ($3 = 'unread' AND EXISTS (
                SELECT 1 FROM messages m
                WHERE m.conversation_id = c.id
                AND m.sender = 'customer'
                AND m.read = false
            ))
        )
        ORDER BY c.updated_at DESC, c.id
        LIMIT $1 OFFSET $2
    `, [limit, offset, filter]);

    return result.rows;
}

async function listUnreadCustomerMessages() {
    const result = await pool.query(`
        SELECT
            id,
            conversation_id AS "conversationId",
            created_at AS "createdAt"
        FROM messages
        WHERE sender = 'customer'
        AND read = false
        ORDER BY created_at ASC, id ASC
    `);

    return result.rows;
}

async function markAdminMessagesRead(conversationId, messageIds) {
    if (!Array.isArray(messageIds) || !messageIds.length) {
        return 0;
    }

    const result = await pool.query(`
        UPDATE messages
        SET read = true
        WHERE conversation_id = $1
        AND sender = 'customer'
        AND read = false
        AND id = ANY($2::text[])
    `, [conversationId, messageIds]);

    return result.rowCount;
}

async function countConversations(filter = 'all') {
    const result = await pool.query(`
        SELECT COUNT(*)::integer AS total
        FROM conversations c
        WHERE (
            $1 = 'all'
            OR ($1 = 'important' AND c.important = true)
            OR ($1 = 'unread' AND EXISTS (
                SELECT 1 FROM messages m
                WHERE m.conversation_id = c.id
                AND m.sender = 'customer'
                AND m.read = false
            ))
        )
    `, [filter]);

    return result.rows[0].total;
}

async function countUnreadCustomerMessages() {
    const result = await pool.query(`
        SELECT COUNT(*)::integer AS total
        FROM messages
        WHERE sender = 'customer'
        AND read = false
    `);

    return result.rows[0].total;
}

async function deleteSupportMessage(conversationId, messageId) {
    const result = await pool.query(`
        DELETE FROM messages
        WHERE conversation_id = $1
        AND id = $2
        RETURNING id
    `, [conversationId, messageId]);

    return result.rowCount > 0;
}

async function deleteSupportConversation(conversationId) {
    const result = await pool.query(`
        DELETE FROM conversations
        WHERE id = $1
        RETURNING id
    `, [conversationId]);

    return result.rowCount > 0;
}

async function setConversationImportant(conversationId, important) {
    const result = await pool.query(`
        UPDATE conversations
        SET important = $2
        WHERE id = $1
        RETURNING id, important
    `, [conversationId, important]);

    return result.rows[0] || null;
}

module.exports = {
    deleteSupportMessage,
    deleteSupportConversation,
    setConversationImportant,
    countUnreadCustomerMessages,
    countConversations,
    markAdminMessagesRead,
    listUnreadCustomerMessages,
    listConversationSummaries,
    getConversationSnapshot,
    markCustomerMessagesRead,
    getMessages,
    addMessage,
    listConversations,
    conversationExists,
    markConversationRead
};
