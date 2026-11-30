const { listCustomers, findCustomerById } = require("../database/customers");
const { readSettings } = require("../database/settings");
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const router = express.Router();

const customersPath = path.join(
  __dirname, "../data/customers.json"
);

const settingsPath = path.join(
  __dirname, "../data/settings.json"
);

// Protect all customer management routes
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");

  if (req.session?.isAdmin !== true) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required."
    });
  }

  next();
});

// Read customers
function readCustomers() {
  return JSON.parse(
    fs.readFileSync(customersPath, "utf8")
  );
}

// Save customers
function saveCustomers(customers) {
  const tempPath = customersPath + ".tmp";

  fs.writeFileSync(
    tempPath,
    JSON.stringify(customers, null, 2),
    { mode: 0o600 }
  );

  fs.renameSync(tempPath, customersPath);
}

// Safe customer information
function safeCustomer(customer) {
  return {
    id: customer.id,
    name: customer.name,
    username: customer.username,
    status: customer.status,
    gameAccounts: customer.gameAccounts || [],
    telegramId: customer.telegramId || null,
    createdAt: customer.createdAt
  };
}

// List and search customers
router.get("/", async (req, res) => {
  const search = String(
    req.query.search || ""
  ).trim().toLowerCase();

  const customers = await listCustomers();

  const results = customers.filter(customer => {
    return [
      customer.name,
      customer.username,
      customer.id
    ].some(value =>
      String(value).toLowerCase().includes(search)
    );
  });

  res.json({
    success: true,
    total: customers.length,
    active: customers.filter(
      c => c.status === "active"
    ).length,
    customers: results.map(safeCustomer)
  });
});

// View individual customer
router.get("/:id", async (req, res) => {
  const customer = await findCustomerById(req.params.id);

  if (!customer) {
    return res.status(404).json({
      success: false,
      message: "Customer not found."
    });
  }

  res.json({
    success: true,
    customer: safeCustomer(customer)
  });
});

// Update customer details
router.patch("/:id", async (req, res) => {
  try {
    const { updateCustomer } = require("../database/customers");
    const { name, username, status } = req.body || {};
    const changes = {};

    if (name !== undefined) {
      if (
        typeof name !== "string" ||
        name.trim().length < 2 ||
        name.trim().length > 80
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid name."
        });
      }
      changes.name = name.trim();
    }

    if (username !== undefined) {
      if (
        typeof username !== "string" ||
        !/^[a-zA-Z0-9_]{3,30}$/.test(username)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid username."
        });
      }
      changes.username = username.toLowerCase();
    }

    if (status !== undefined) {
      if (!["active", "suspended"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid account status."
        });
      }
      changes.status = status;
    }

    const customer = await updateCustomer(
      req.params.id,
      changes
    );

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found."
      });
    }

    res.json({
      success: true,
      customer: safeCustomer(customer)
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "Username already exists."
      });
    }

    console.error("Customer update error:", error.code);

    res.status(500).json({
      success: false,
      message: "Unable to update customer."
    });
  }
});

// Link a game account
router.post("/:id/games", async (req, res) => {
  try {
    const { findCustomerById } = require("../database/customers");
    const { linkGameAccount } = require("../database/gameAccounts");

    const customer = await findCustomerById(req.params.id);

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found."
      });
    }

    const { gameId, username } = req.body || {};
    const settings = await readSettings();
    const game = settings.games.find(g => g.id === gameId);

    if (
      !game ||
      typeof username !== "string" ||
      !username.trim() ||
      username.trim().length > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid game account details."
      });
    }

    await linkGameAccount(customer.id, game, username);

    const updated = await findCustomerById(customer.id);

    res.status(201).json({
      success: true,
      customer: safeCustomer(updated)
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "This game account is already linked."
      });
    }

    console.error("Game linking error:", error.code);

    res.status(500).json({
      success: false,
      message: "Unable to link game account."
    });
  }
});

// Remove a linked game account
router.delete("/:id/games/:accountId", async (req, res) => {
  try {
    const { findCustomerById } = require("../database/customers");
    const { removeGameAccount } = require("../database/gameAccounts");

    const customer = await findCustomerById(req.params.id);

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found."
      });
    }

    const removed = await removeGameAccount(
      customer.id,
      req.params.accountId
    );

    if (!removed) {
      return res.status(404).json({
        success: false,
        message: "Game account not found."
      });
    }

    const updated = await findCustomerById(customer.id);

    res.json({
      success: true,
      customer: safeCustomer(updated)
    });

  } catch (error) {
    console.error("Game removal error:", error.code);

    res.status(500).json({
      success: false,
      message: "Unable to remove game account."
    });
  }
});

// Handle unexpected errors
router.use((error, req, res, next) => {
  console.error("Customer management error:", error);

  res.status(500).json({
    success: false,
    message: "Customer management request failed."
  });
});


router.delete("/:id", async (req, res) => {
  try {
    const pool = require("../database/pool");

    const result = await pool.query(
      "DELETE FROM customers WHERE id = $1 RETURNING id",
      [req.params.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Customer not found."
      });
    }

    res.json({
      success: true,
      message: "Customer deleted successfully."
    });

  } catch (error) {
    console.error("Customer deletion error:", error.code);

    res.status(500).json({
      success: false,
      message: "Unable to delete customer."
    });
  }
});

module.exports = router;