/*
 * Supabase client wrapper for Smart Expense Tracker.
 *
 * Uses the Supabase REST API (PostgREST) + Auth API directly via fetch(),
 * so there is no npm dependency.  Works in the browser only.
 *
 * Usage:
 *   Supabase.init(url, anonKey);
 *   var session = await Supabase.signIn(username, password);
 *   var txs = await Supabase.fetchTransactions();
 *   await Supabase.upsertTransaction(tx);
 *
 * If no config is provided, isConfigured() returns false and the app
 * falls back to pure LocalStorage mode.
 */
(function (root) {
  "use strict";

  var URL = "";
  var ANON_KEY = "";
  var accessToken = null;
  var userId = null;

  // ---- Config ------------------------------------------------------------
  function init(url, anonKey) {
    URL = url || "";
    ANON_KEY = anonKey || "";
  }

  function isConfigured() {
    return !!URL && !!ANON_KEY;
  }

  function setSession(token, id) {
    accessToken = token;
    userId = id;
    try {
      localStorage.setItem("smart-expense-tracker:sb_token", token || "");
      localStorage.setItem("smart-expense-tracker:sb_uid", id || "");
    } catch (e) { /* ignore */ }
  }

  function clearSession() {
    accessToken = null;
    userId = null;
    try {
      localStorage.removeItem("smart-expense-tracker:sb_token");
      localStorage.removeItem("smart-expense-tracker:sb_uid");
    } catch (e) { /* ignore */ }
  }

  function restoreSession() {
    try {
      accessToken = localStorage.getItem("smart-expense-tracker:sb_token") || null;
      userId = localStorage.getItem("smart-expense-tracker:sb_uid") || null;
    } catch (e) { /* ignore */ }
  }

  function getUserId() { return userId; }
  function isAuthenticated() { return !!accessToken; }

  // ---- Internal fetch helper --------------------------------------------
  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({
      "apikey": ANON_KEY,
      "Content-Type": "application/json",
      // When unauthenticated, send publishable key on Authorization too
      // (required by Supabase for REST API access with new key format).
      "Authorization": "Bearer " + (accessToken || ANON_KEY)
    }, opts.headers || {});
    return fetch(URL + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      if (!res.ok) {
        return res.json().then(function (err) {
          throw new Error(err.message || err.error || "API error " + res.status);
        });
      }
      return res.json();
    });
  }

  // ---- Auth --------------------------------------------------------------
  // Supabase Auth uses email.  We create a synthetic email:
  //   username → username@expense-tracker.local
  function syntheticEmail(username) {
    return String(username).trim().toLowerCase() + "@expense-tracker.app";
  }

  function signUp(username, password) {
    return fetch(URL + "/auth/v1/signup", {
      method: "POST",
      headers: {
        "apikey": ANON_KEY,
        "Authorization": "Bearer " + ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: syntheticEmail(username),
        password: password,
        data: { username: username }
      })
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.message || data.error || "Signup failed");
        // If signup returns a session (email confirmation disabled), use it.
        if (data.access_token) {
          setSession(data.access_token, data.user.id);
          return { ok: true, user: { username: username, id: data.user.id } };
        }
        // If email confirmation is required, try to sign in immediately
        // (works if confirmation is disabled after signup).
        return signIn(username, password).then(function (loginResult) {
          if (loginResult.ok) return loginResult;
          // If login fails (email not confirmed), return success but
          // without a remote session — app falls back to local mode.
          return { ok: true, user: { username: username, id: data.id || null }, needsConfirmation: true };
        });
      });
    }).catch(function (err) {
      return { ok: false, error: err.message };
    });
  }

  function signIn(username, password) {
    return fetch(URL + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: {
        "apikey": ANON_KEY,
        "Authorization": "Bearer " + ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: syntheticEmail(username),
        password: password
      })
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.message || data.error || "Login failed");
        setSession(data.access_token, data.user.id);
        return { ok: true, user: { username: username, id: data.user.id } };
      });
    }).catch(function (err) {
      return { ok: false, error: err.message };
    });
  }

  function signOut() {
    clearSession();
  }

  // ---- Transactions ------------------------------------------------------
  function fetchTransactions() {
    return api("/rest/v1/transactions?order=tx_date.desc,created_at.desc")
      .then(function (rows) {
        return rows.map(function (r) {
          return {
            id: r.id,
            type: r.type,
            amount: Number(r.amount),
            category: r.category,
            description: r.description || "",
            date: r.tx_date
          };
        });
      });
  }

  function upsertTransaction(tx) {
    return api("/rest/v1/transactions", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates" },
      body: {
        id: tx.id,
        user_id: userId,
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        description: tx.description || "",
        tx_date: tx.date
      }
    });
  }

  function deleteTransaction(id) {
    return api("/rest/v1/transactions?id=eq." + encodeURIComponent(id), {
      method: "DELETE"
    });
  }

  function deleteAllTransactions() {
    return api("/rest/v1/transactions?user_id=eq." + encodeURIComponent(userId), {
      method: "DELETE"
    });
  }

  // ---- Budgets -----------------------------------------------------------
  function fetchBudgets() {
    return api("/rest/v1/budgets").then(function (rows) {
      var map = {};
      rows.forEach(function (r) { map[r.category] = Number(r.limit_amount); });
      return map;
    });
  }

  function upsertBudget(category, amount) {
    return api("/rest/v1/budgets", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates" },
      body: {
        user_id: userId,
        category: category,
        limit_amount: amount
      }
    });
  }

  function deleteBudget(category) {
    return api(
      "/rest/v1/budgets?user_id=eq." + encodeURIComponent(userId) +
      "&category=eq." + encodeURIComponent(category),
      { method: "DELETE" }
    );
  }

  // ---- Custom Categories -------------------------------------------------
  function fetchCategories() {
    return api("/rest/v1/categories").then(function (rows) {
      var map = {};
      rows.forEach(function (r) {
        map[r.name] = {
          color: r.color || "#8b5cf6",
          keywords: Array.isArray(r.keywords) ? r.keywords : []
        };
      });
      return map;
    });
  }

  function upsertCategory(name, color, keywords) {
    return api("/rest/v1/categories", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates" },
      body: {
        user_id: userId,
        name: name,
        color: color,
        keywords: keywords || []
      }
    });
  }

  function deleteCategory(name) {
    return api(
      "/rest/v1/categories?user_id=eq." + encodeURIComponent(userId) +
      "&name=eq." + encodeURIComponent(name),
      { method: "DELETE" }
    );
  }

  // ---- Realtime (WebSocket via Supabase Realtime) ------------------------
  // We use the Supabase Realtime REST channel.  Returns an unsubscribe fn.
  function subscribe(table, callback) {
    if (!isConfigured() || !accessToken) return function () {};
    // Supabase Realtime uses a WebSocket; we use the JS client-less approach
    // by polling at a low frequency as a lightweight fallback.
    // For true realtime, load @supabase/supabase-js — but we keep zero-deps.
    var timer = setInterval(function () {
      pullTable(table).then(function (data) {
        if (data) callback(data);
      }).catch(function () { /* ignore polling errors */ });
    }, 5000); // poll every 5 seconds
    return function () { clearInterval(timer); };
  }

  function pullTable(table) {
    switch (table) {
      case "transactions": return fetchTransactions();
      case "budgets":      return fetchBudgets();
      case "categories":   return fetchCategories();
      default:             return Promise.resolve(null);
    }
  }

  // ---- Export ------------------------------------------------------------
  root.Supabase = {
    init: init,
    isConfigured: isConfigured,
    setSession: setSession,
    clearSession: clearSession,
    restoreSession: restoreSession,
    getUserId: getUserId,
    isAuthenticated: isAuthenticated,
    // Auth
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    // Transactions
    fetchTransactions: fetchTransactions,
    upsertTransaction: upsertTransaction,
    deleteTransaction: deleteTransaction,
    deleteAllTransactions: deleteAllTransactions,
    // Budgets
    fetchBudgets: fetchBudgets,
    upsertBudget: upsertBudget,
    deleteBudget: deleteBudget,
    // Categories
    fetchCategories: fetchCategories,
    upsertCategory: upsertCategory,
    deleteCategory: deleteCategory,
    // Realtime (polling fallback)
    subscribe: subscribe
  };
})(typeof self !== "undefined" ? self : this);
