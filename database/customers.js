const pool = require("./pool");

const customerFields = `
    c.id,
    c.name,
    c.username,
    c.password_hash AS "passwordHash",
    c.email,
    c.email_verified AS "emailVerified",
    c.marketing_consent AS "marketingConsent",
    c.marketing_consent_at AS "marketingConsentAt",
    c.status,
    c.telegram_id AS "telegramId",
    c.created_at AS "createdAt",
    c.updated_at AS "updatedAt",
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', a.id,
                    'gameId', a.game_id,
                    'gameName', a.game_name,
                    'username', a.username,
                    'linkedAt', a.linked_at
                ) ORDER BY a.linked_at
            )
            FROM game_accounts a
            WHERE a.customer_id = c.id
        ),
        '[]'::jsonb
    ) AS "gameAccounts"
`;

async function findCustomerById(id) {
    const result = await pool.query(
        `SELECT ${customerFields}
         FROM customers c
         WHERE c.id = $1`,
        [id]
    );

    return result.rows[0] || null;
}

async function findCustomerByLogin(login) {
    const result = await pool.query(
        `SELECT ${customerFields}
         FROM customers c
         WHERE LOWER(c.username) = LOWER($1)
            OR LOWER(c.email) = LOWER($1)
         LIMIT 2`,
        [login]
    );

    return result.rows.length === 1
        ? result.rows[0]
        : null;
}

async function createCustomer(customer) {
    await pool.query(
        `INSERT INTO customers (
            id, name, username, password_hash,
            email, email_verified,
            marketing_consent, marketing_consent_at,
            status, telegram_id, created_at, updated_at
        ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11, $12
        )`,
        [
            customer.id,
            customer.name,
            customer.username,
            customer.passwordHash,
            customer.email || null,
            customer.emailVerified === true,
            customer.marketingConsent === true,
            customer.marketingConsentAt || null,
            customer.status || "active",
            customer.telegramId || null,
            customer.createdAt,
            customer.updatedAt || customer.createdAt
        ]
    );

    return findCustomerById(customer.id);
}


async function listCustomers() {
    const result = await pool.query(
        `SELECT ${customerFields}
         FROM customers c
         ORDER BY c.created_at DESC, c.id`
    );

    return result.rows;
}


async function updateCustomer(id, changes) {
    const allowed = ["name", "username", "status"];
    const values = [];
    const fields = [];

    for (const key of allowed) {
        if (changes[key] !== undefined) {
            values.push(changes[key]);
            fields.push(key + " = $" + values.length);
        }
    }

    if (fields.length === 0) {
        return findCustomerById(id);
    }

    fields.push("updated_at = NOW()");
    values.push(id);

    const result = await pool.query(
        `UPDATE customers
         SET ${fields.join(", ")}
         WHERE id = $${values.length}
         RETURNING id`,
        values
    );

    if (result.rowCount === 0) {
        return null;
    }

    return findCustomerById(id);
}

async function listSupportCustomers() {
    const result = await pool.query(`
        SELECT
            c.id,
            c.name,
            c.username,
            c.status
        FROM customers c
        INNER JOIN conversations conv
            ON conv.id = 'customer-' || c.id
        ORDER BY c.id
    `);

    return result.rows;
}

module.exports = {
    listSupportCustomers,
    updateCustomer,
    listCustomers,
    findCustomerById,
    findCustomerByLogin,
    createCustomer
};
