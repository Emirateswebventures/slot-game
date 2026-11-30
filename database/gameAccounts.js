const pool = require("./pool");
const crypto = require("crypto");

async function linkGameAccount(customerId, game, username) {
  const result = await pool.query(
    `INSERT INTO game_accounts
      (id, customer_id, game_id, game_name, username, linked_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     RETURNING id`,
    [
      crypto.randomUUID(),
      customerId,
      game.id,
      game.name,
      username.trim()
    ]
  );

  return result.rows[0];
}

async function removeGameAccount(customerId, accountId) {
  const result = await pool.query(
    `DELETE FROM game_accounts
     WHERE customer_id = $1 AND id = $2
     RETURNING id`,
    [customerId, accountId]
  );

  return result.rowCount === 1;
}

module.exports = {
  linkGameAccount,
  removeGameAccount
};
