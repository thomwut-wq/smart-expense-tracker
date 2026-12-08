/*
 * Client-side authentication for the Smart Expense Tracker.
 *
 * Provides a lightweight user-account system that lives entirely in the
 * browser (LocalStorage). Passwords are never stored in plaintext — they
 * are hashed with a per-user salt using the Web Crypto API (SHA-256).
 *
 * This is NOT secure against a determined attacker with access to the
 * browser, but it matches the "no backend" philosophy of the app and is
 * sufficient to keep casual snooping out and to give each user their own
 * private set of transactions.
 *
 * Works both in the browser (attached to window.ExpenseAuth) and in Node
 * (module.exports) so the logic can be unit-tested.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ExpenseAuth = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var USERS_KEY = "smart-expense-tracker:users";
  var SESSION_KEY = "smart-expense-tracker:session";
  var TX_PREFIX = "smart-expense-tracker:transactions:";
  var BUDGET_PREFIX = "smart-expense-tracker:budgets:";
  var CAT_PREFIX = "smart-expense-tracker:categories:";

  // ---- Storage abstraction (works in browser + Node tests) -------------
  function getStore() {
    if (typeof localStorage !== "undefined") return localStorage;
    if (typeof global !== "undefined" && global.__testStore) return global.__testStore;
    throw new Error("No storage available");
  }

  function readJSON(key, fallback) {
    try {
      var raw = getStore().getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      getStore().setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---- Crypto -----------------------------------------------------------
  // Uses Web Crypto API when available (browser + Node 18+ via globalThis.crypto).
  function getCrypto() {
    if (typeof crypto !== "undefined" && crypto.subtle) return crypto;
    if (typeof global !== "undefined" && global.crypto && global.crypto.subtle) {
      return global.crypto;
    }
    return null;
  }

  function randomSalt() {
    var c = getCrypto();
    if (c && c.getRandomValues) {
      var arr = new Uint8Array(16);
      c.getRandomValues(arr);
      return toHex(arr);
    }
    // Fallback (less secure) — only used in very old environments.
    return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }

  function toHex(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) {
      var h = bytes[i].toString(16);
      out += h.length === 1 ? "0" + h : h;
    }
    return out;
  }

  async function hashPassword(password, salt) {
    var c = getCrypto();
    var input = salt + ":" + String(password);
    if (c && c.subtle && c.subtle.digest) {
      var data = new TextEncoder().encode(input);
      var buf = await c.subtle.digest("SHA-256", data);
      return toHex(new Uint8Array(buf));
    }
    // Fallback simple hash (djb2) — only when Web Crypto is unavailable.
    var h = 5381;
    for (var i = 0; i < input.length; i++) {
      h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
    }
    return h.toString(16);
  }

  // ---- Users ------------------------------------------------------------
  function loadUsers() {
    var users = readJSON(USERS_KEY, {});
    return users && typeof users === "object" ? users : {};
  }

  function saveUsers(users) {
    return writeJSON(USERS_KEY, users);
  }

  function normalizeUsername(name) {
    return String(name || "").trim().toLowerCase();
  }

  function validateCredentials(username, password) {
    if (!username || !password) {
      return "Username and password are required.";
    }
    if (username.length < 3) {
      return "Username must be at least 3 characters.";
    }
    if (password.length < 6) {
      return "Password must be at least 6 characters.";
    }
    return null;
  }

  async function register(username, password) {
    username = normalizeUsername(username);
    var err = validateCredentials(username, password);
    if (err) return { ok: false, error: err };

    // Try Supabase first if configured.
    if (typeof Supabase !== "undefined" && Supabase.isConfigured()) {
      var sbResult = await Supabase.signUp(username, password);
      if (sbResult.ok) {
        setSession(username);
        return { ok: true, user: { username: username }, remote: true };
      }
      // If Supabase says username taken, return that error.
      if (sbResult.error && /already|exists|registered/i.test(sbResult.error)) {
        return { ok: false, error: "That username is already taken." };
      }
      // Report any other failure rather than silently creating a
      // local-only account that would never sync.
      return { ok: false, error: sbResult.error || "Could not create account. Please try again." };
    }

    // Local fallback.
    var users = loadUsers();
    if (users[username]) {
      return { ok: false, error: "That username is already taken." };
    }
    var salt = randomSalt();
    var hash = await hashPassword(password, salt);
    users[username] = { salt: salt, hash: hash, createdAt: new Date().toISOString() };
    saveUsers(users);
    setSession(username);
    return { ok: true, user: { username: username } };
  }

  async function login(username, password) {
    username = normalizeUsername(username);
    if (!username || !password) {
      return { ok: false, error: "Username and password are required." };
    }

    // Try Supabase first if configured.
    if (typeof Supabase !== "undefined" && Supabase.isConfigured()) {
      var sbResult = await Supabase.signIn(username, password);
      if (sbResult.ok) {
        setSession(username);
        return { ok: true, user: { username: username }, remote: true };
      }
      // If Supabase says invalid credentials, try local as fallback
      // (user may have registered locally before Supabase was set up).
    }

    // Local fallback.
    var users = loadUsers();
    var record = users[username];
    if (!record) {
      return { ok: false, error: "No account found with that username." };
    }
    var hash = await hashPassword(password, record.salt);
    if (hash !== record.hash) {
      return { ok: false, error: "Incorrect password." };
    }
    setSession(username);
    return { ok: true, user: { username: username } };
  }

  // ---- Session ----------------------------------------------------------
  function setSession(username) {
    writeJSON(SESSION_KEY, { username: username, at: new Date().toISOString() });
  }

  function getCurrentUser() {
    var session = readJSON(SESSION_KEY, null);
    if (!session || !session.username) return null;
    return { username: session.username };
  }

  function logout() {
    try { getStore().removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  // ---- Per-user transaction storage key ---------------------------------
  function transactionsKey(username) {
    return TX_PREFIX + normalizeUsername(username);
  }

  function budgetsKey(username) {
    return BUDGET_PREFIX + normalizeUsername(username);
  }

  function categoriesKey(username) {
    return CAT_PREFIX + normalizeUsername(username);
  }

  return {
    register: register,
    login: login,
    logout: logout,
    getCurrentUser: getCurrentUser,
    transactionsKey: transactionsKey,
    budgetsKey: budgetsKey,
    categoriesKey: categoriesKey,
    hashPassword: hashPassword,
    // Exposed for testing only.
    _loadUsers: loadUsers,
    _clearAll: function () {
      try {
        getStore().removeItem(USERS_KEY);
        getStore().removeItem(SESSION_KEY);
      } catch (e) { /* ignore */ }
    }
  };
});
