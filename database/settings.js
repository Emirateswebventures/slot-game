const pool = require("./pool");

async function readSettings() {
    const result = await pool.query(`
        SELECT
            COALESCE(
                (SELECT jsonb_object_agg(key, value)
                 FROM settings),
                '{}'::jsonb
            ) ||
            jsonb_build_object(
                'games',
                COALESCE(
                    (SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', id,
                            'name', name,
                            'image', image,
                            'player', player,
                            'agent', agent,
                            'enabled', enabled
                        ) ORDER BY sort_order, id
                    ) FROM games),
                    '[]'::jsonb
                )
            ) AS settings
    `);

    return result.rows[0].settings;
}

async function saveSettings(settings) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        await client.query(
            "LOCK TABLE games, settings IN SHARE ROW EXCLUSIVE MODE"
        );

        const ids = settings.games.map(g => g.id);

        await client.query(
            "DELETE FROM games WHERE NOT (id = ANY($1::text[]))",
            [ids]
        );

        for (const [index, g] of settings.games.entries()) {
            await client.query(`
                INSERT INTO games (
                    id, name, image, player,
                    agent, enabled, sort_order
                ) VALUES ($1,$2,$3,$4,$5,$6,$7)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    image = EXCLUDED.image,
                    player = EXCLUDED.player,
                    agent = EXCLUDED.agent,
                    enabled = EXCLUDED.enabled,
                    sort_order = EXCLUDED.sort_order
            `, [
                g.id, g.name, g.image,
                g.player, g.agent, g.enabled, index
            ]);
        }

        for (const key of ["websiteName", "social", "support", "homepage"]) {
            if (settings[key] === undefined) continue;

            await client.query(`
                INSERT INTO settings (key, value)
                VALUES ($1, $2::jsonb)
                ON CONFLICT (key) DO UPDATE SET
                    value = EXCLUDED.value
            `, [key, JSON.stringify(settings[key])]);
        }

        await client.query("COMMIT");

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    readSettings,
    saveSettings
};
