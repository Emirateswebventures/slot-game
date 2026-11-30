const { findCustomerById } = require("../database/customers");
const {
  findCustomerByLogin,
  createCustomer
} = require("../database/customers");

const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const router = express.Router();

const customersPath = path.join(
  __dirname, "../data/customers.json"
);

// Read customer database
function readCustomers() {
  return JSON.parse(
    fs.readFileSync(customersPath, "utf8")
  );
}

// Save customer database
function saveCustomers(customers) {
  const tempPath = customersPath + ".tmp";

  fs.writeFileSync(
    tempPath,
    JSON.stringify(customers, null, 2),
    { mode: 0o600 }
  );

  fs.renameSync(tempPath, customersPath);
}

// Safe customer profile
function safeCustomer(customer) {
  return {
    id: customer.id,
    name: customer.name,
    username: customer.username,
        email: customer.email || null,
        emailVerified: customer.emailVerified === true,
        marketingConsent: customer.marketingConsent === true,
    status: customer.status,
    gameAccounts: customer.gameAccounts,
    createdAt: customer.createdAt
  };
}

// Authentication rate limit
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many attempts. Try again later."
  }
});

// Customer registration
router.post("/register", authLimiter, async (req, res) => {
  try {
    const { name, email, password, marketingConsent } = req.body || {};

        const normalizedEmail = typeof email === "string"
            ? email.trim().toLowerCase()
            : "";

        const username = "sr_" + crypto.randomBytes(10).toString("hex");

        if (
            normalizedEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

    if (
      typeof name !== "string" ||
      name.trim().length < 2 ||
      name.trim().length > 80 ||
      typeof username !== "string" ||
      !/^[a-zA-Z0-9_]{3,30}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration details."
      });
    }

    const normalizedUsername = username.toLowerCase();

    const passwordHash = await bcrypt.hash(password, 12);

    if (
      await findCustomerByLogin(normalizedEmail) ||
      await findCustomerByLogin(normalizedUsername)
    ) {
      return res.status(409).json({
        success: false,
        message: "Email address already registered."
      });
    }

    const customer = {
      id: "SR-" + crypto.randomUUID(),
      name: name.trim(),
      username: normalizedUsername,
            email: normalizedEmail,
            emailVerified: false,
            marketingConsent: marketingConsent === true,
            marketingConsentAt: marketingConsent === true
                ? new Date().toISOString()
                : null,
      passwordHash,
      status: "active",
      gameAccounts: [],
      telegramId: null,
      createdAt: new Date().toISOString()
    };

    await createCustomer(customer);

    res.status(201).json({
      success: true,
      message: "Account created successfully.",
      customer: safeCustomer(customer)
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "Email address already registered."
      });
    }

    console.error("Registration error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to create account."
    });
  }
});

// Customer login
router.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, username, password } = req.body || {};
        const identifier = email ?? username;

    if (
      typeof identifier !== "string" ||
      typeof password !== "string" ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid login details."
      });
    }

    const customer = await findCustomerByLogin(
      identifier.toLowerCase().trim()
    );

    if (
      !customer ||
      !(await bcrypt.compare(
        password, customer.passwordHash
      )) ||
      customer.status !== "active"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials or inactive account."
      });
    }

    req.session.regenerate(error => {
      if (error) {
        return res.status(500).json({
          success: false,
          message: "Session error."
        });
      }

      req.session.customerId = customer.id;

      req.session.save(error => {
        if (error) {
          return res.status(500).json({
            success: false,
            message: "Unable to save session."
          });
        }

        res.json({
          success: true,
          customer: safeCustomer(customer)
        });
      });
    });

  } catch (error) {
    console.error("Customer login error:", error);

    res.status(500).json({
      success: false,
      message: "Login failed."
    });
  }
});

// Check customer session
router.get("/session", async (req, res) => {
  res.set("Cache-Control", "no-store");

  const customer = req.session.customerId
      ? await findCustomerById(req.session.customerId)
      : null;

  if (!customer || customer.status !== "active") {
    return res.json({
      authenticated: false
    });
  }

  res.json({
    authenticated: true,
    customer: safeCustomer(customer)
  });
});

// Customer logout
router.post("/logout", (req, res) => {
    req.session.destroy(error => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: "Logout failed."
            });
        }

        res.clearCookie("slotsroom.customer.sid", {
            path: "/",
            httpOnly: true,
            sameSite: "strict"
        });

        res.json({
            success: true,
            message: "Logged out successfully."
        });
    });
});

module.exports = router;