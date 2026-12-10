require("dotenv").config({ quiet: true });

import { createClient} from '@supabase/supabase-js';

const pool = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY
);

pool.on("error", (error) => {
    console.error("Database pool error:", error.message);
});

module.exports = pool;
