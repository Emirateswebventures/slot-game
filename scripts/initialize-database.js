const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const pool = require("../database/pool");

const {
    readSettings,
    saveSettings
} = require("../database/settings");

async function initialize() {
    try {
        const result = await pool.query(`
            SELECT
                current_database() AS database,
                (SELECT COUNT(*) FROM games) AS games,
                (SELECT COUNT(*) FROM customers) AS customers,
                (SELECT COUNT(*) FROM settings) AS settings
        `);

        const state = result.rows[0];

        console.log("Target database:", state.database);

        if (
            Number(state.games) > 0 ||
            Number(state.customers) > 0 ||
            Number(state.settings) > 0
        ) {
            throw new Error(
                "Database is not empty. Initialization cancelled."
            );
        }

        const initialSettings = JSON.parse(
            fs.readFileSync(
                path.join(
                    __dirname,
                    "../database/initial-settings.json"
                ),
                "utf8"
            )
        );

        await saveSettings(initialSettings);

        const saved = await readSettings();

        assert.deepEqual(saved.games, initialSettings.games);
        assert.deepEqual(saved.social, initialSettings.social);
        assert.deepEqual(saved.support, initialSettings.support);
        assert.deepEqual(saved.homepage, initialSettings.homepage);

        console.log("Games imported:", saved.games.length);
        console.log("Social settings imported: PASS");
        console.log("Support settings imported: PASS");
        console.log("Homepage settings imported: PASS");
        console.log("Database initialization: PASS");

    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

initialize();
