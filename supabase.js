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
  var refreshToken = null;
  var userId = null;
  var refreshing = null; // in-flight refresh promise, shared by concurrent 401s

  // ---- Config ------------------------------------------------------------
  function init(url, anonKey) {
    URL = url || "";
    ANON_KEY = anonKey || "";
  }

  function isConfigured() {
    return !!URL && !!ANON_KEY;
  }

  function setSession(token, id, refresh) {
    accessToken = token;
    userId = id;
    refreshToken = refresh || null;
    try {
      localStorage.setItem("smart-expense-tracker:sb_token", token || "");
      localStorage.setItem("smart-expense-tracker:sb_uid", id || "");
      localStorage.setItem("smart-expense-tracker:sb_refresh", refresh || "");
    } catch (e) { /* ignore */ }
  }

  function clearSession() {
    accessToken = null;
    refreshToken = null;
    userId = null;
    try {
      localStorage.removeItem("smart-expense-tracker:sb_token");
      localStorage.removeItem("smart-expense-tracker:sb_uid");
      localStorage.removeItem("smart-expense-tracker:sb_refresh");
    } catch (e) { /* ignore */ }
  }

  function restoreSession() {
    try {
      accessToken = localStorage.getItem("smart-expense-tracker:sb_token") || null;
      userId = localStorage.getItem("smart-expense-tracker:sb_uid") || null;
      refreshToken = localStorage.getItem("smart-expense-tracker:sb_refresh") || null;
    } catch (e) { /* ignore */ }
  }

  function getUserId() { return userId; }
  function isAuthenticated() { return !!accessToken; }

  // ---- Internal fetch helpers -------------------------------------------
  // PostgREST answers inserts with 201 and deletes with 204, both with an
  // empty body, so the body is only parsed when there is one.
  function readBody(res) {
    return res.text().then(function (text) {
      if (!text) return null;
      try { return JSON.parse(text); } catch (e) { return text; }
    });
  }

  function errorMessage(data, fallback) {
    if (data && typeof data === "object") {
      return data.message || data.msg || data.error_description || data.error || fallback;
    }
    return data || fallback;
  }

  // Exchange the refresh token for a new access token (they last 1 hour).
  function refreshSession() {
    if (!refreshToken) return Promise.reject(new Error("Session expired — please sign in again"));
    if (refreshing) return refreshing;
    refreshing = fetch(URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: {
        "apikey": ANON_KEY,
        "Authorization": "Bearer " + ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: refreshToken })
    }).then(function (res) {
      return readBody(res).then(function (data) {
        if (!res.ok) throw new Error(errorMessage(data, "Session expired — please sign in again"));
        setSession(data.access_token, data.user.id, data.refresh_token);
      });
    });
    refreshing.then(clear, clear);
    function clear() { refreshing = null; }
    return refreshing;
  }

  function api(path, opts, retried) {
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
      if (res.status === 401 && !retried && refreshToken) {
        return refreshSession().then(function () { return api(path, opts, true); });
      }
      return readBody(res).then(function (data) {
        if (!res.ok) {
          var err = new Error(errorMessage(data, "API error " + res.status));
          err.status = res.status;
          throw err;
        }
        if (opts.withCount) return { data: data, count: rowCount(res) };
        return data;
      });
    });
  }

  // Total rows from a Prefer: count=exact response ("0-0/42", "*/0"), or
  // null when the header is missing or unreadable.
  function rowCount(res) {
    var range = res.headers && res.headers.get ? res.headers.get("Content-Range") : null;
    var m = range && /\/(\d+)$/.exec(range);
    return m ? Number(m[1]) : null;
  }

  // ---- Tables ------------------------------------------------------------
  // The Supabase project is shared with other apps, so every object this app
  // creates is prefixed with the repo name (see schema.sql).
  var TABLE_PREFIX = "smart_expense_tracker_";
  var TABLES = {
    transactions: TABLE_PREFIX + "transactions",
    budgets:      TABLE_PREFIX + "budgets",
    categories:   TABLE_PREFIX + "categories",
    recurring:    TABLE_PREFIX + "recurring"
  };
  var REST = "/rest/v1/";

  // ---- Auth --------------------------------------------------------------
  // Supabase Auth uses email.  We create a synthetic email:
  //   username → username@smart-expense-tracker.invalid
  // .invalid is reserved (RFC 2606), so no one can own the domain and any
  // mail Supabase tries to send can never be delivered to a real inbox.
  // schema.sql matches on this domain; change both together.
  var EMAIL_DOMAIN = "smart-expense-tracker.invalid";
  function syntheticEmail(username) {
    return String(username).trim().toLowerCase() + "@" + EMAIL_DOMAIN;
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
      return readBody(res).then(function (data) {
        if (!res.ok) throw new Error(errorMessage(data, "Signup failed"));
        // If signup returns a session (email confirmation disabled), use it.
        if (data.access_token) {
          setSession(data.access_token, data.user.id, data.refresh_token);
          return { ok: true, user: { username: username, id: data.user.id } };
        }
        // No session means the project still requires email confirmation,
        // which the synthetic address can never complete.
        return signIn(username, password).then(function (loginResult) {
          if (loginResult.ok) return loginResult;
          return {
            ok: false,
            needsConfirmation: true,
            error: "Account created, but Supabase requires email confirmation. " +
              "Turn off Authentication → Providers → Email → \"Confirm email\" in Supabase."
          };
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
      return readBody(res).then(function (data) {
        if (!res.ok) throw new Error(errorMessage(data, "Login failed"));
        setSession(data.access_token, data.user.id, data.refresh_token);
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
  // tx_date is the local calendar day the user sees; tx_at keeps the exact
  // time. Older rows have only tx_date: read them as local noon on that day,
  // so the day is the same in every time zone.
  var DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function localDay(value) {
    if (DATE_ONLY.test(value)) return value;
    var d = new Date(value);
    if (isNaN(d.getTime())) return value;
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function exactTime(value) {
    if (!value || DATE_ONLY.test(value)) return null;
    var d = new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  function rowDate(r) {
    var at = exactTime(r.tx_at);
    if (at) return at;
    var p = String(r.tx_date || "").split("-");
    if (p.length !== 3) return r.tx_date;
    return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0).toISOString();
  }

  function fetchTransactions() {
    return api(REST + TABLES.transactions + "?order=tx_date.desc,tx_at.desc.nullslast,created_at.desc")
      .then(function (rows) {
        return rows.map(function (r) {
          return {
            id: r.id,
            type: r.type,
            amount: Number(r.amount),
            category: r.category,
            description: r.description || "",
            date: rowDate(r)
          };
        });
      });
  }

  function toRow(tx) {
    return {
      id: tx.id,
      user_id: userId,
      type: tx.type,
      amount: tx.amount,
      category: tx.category,
      description: tx.description || "",
      tx_date: localDay(tx.date),
      tx_at: exactTime(tx.date)
    };
  }

  // Upserts many transactions in a single request.
  function upsertTransactions(txs) {
    if (!txs.length) return Promise.resolve(null);
    return api(REST + TABLES.transactions + "?on_conflict=id", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates" },
      body: txs.map(toRow)
    });
  }

  function upsertTransaction(tx) {
    return upsertTransactions([tx]);
  }

  function deleteTransaction(id) {
    return api(REST + TABLES.transactions + "?id=eq." + encodeURIComponent(id), {
      method: "DELETE"
    });
  }

  function deleteAllTransactions() {
    return api(REST + TABLES.transactions + "?user_id=eq." + encodeURIComponent(userId), {
      method: "DELETE"
    });
  }

  // ---- Budgets -----------------------------------------------------------
  function fetchBudgets() {
    return api(REST + TABLES.budgets).then(function (rows) {
      var map = {};
      rows.forEach(function (r) { map[r.category] = Number(r.limit_amount); });
      return map;
    });
  }

  function upsertBudget(category, amount) {
    // Conflict target must match unique (user_id, category), not the id PK.
    return api(REST + TABLES.budgets + "?on_conflict=user_id,category", {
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
      REST + TABLES.budgets + "?user_id=eq." + encodeURIComponent(userId) +
      "&category=eq." + encodeURIComponent(category),
      { method: "DELETE" }
    );
  }

  // ---- Custom Categories -------------------------------------------------
  function fetchCategories() {
    return api(REST + TABLES.categories).then(function (rows) {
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
    // Conflict target must match unique (user_id, name), not the id PK.
    return api(REST + TABLES.categories + "?on_conflict=user_id,name", {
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
      REST + TABLES.categories + "?user_id=eq." + encodeURIComponent(userId) +
      "&name=eq." + encodeURIComponent(name),
      { method: "DELETE" }
    );
  }

  // ---- Recurring items ---------------------------------------------------
  // The table is newer than the others: until it is created (schema.sql),
  // PostgREST answers 404. fetchRecurring() then resolves null, so callers
  // keep their local items instead of reporting an error.
  function isMissingTable(err) { return !!err && err.status === 404; }

  function toRecRow(item) {
    return {
      id: item.id,
      user_id: userId,
      name: item.name,
      type: item.type,
      category: item.category,
      fixed: !!item.fixed,
      amount: item.amount == null ? null : item.amount,
      auto: !!item.auto,
      frequency: item.frequency,
      repeat_every: item.interval,
      start_date: item.startDate,
      end_date: item.endDate || null,
      handled_through: item.handledThrough || null,
      done_dates: item.doneDates || []
    };
  }

  function fromRecRow(r) {
    return {
      id: r.id,
      name: r.name,
      type: r.type,
      category: r.category,
      fixed: !!r.fixed,
      amount: r.amount == null ? null : Number(r.amount),
      auto: !!r.auto,
      frequency: r.frequency,
      interval: Number(r.repeat_every) || 1,
      startDate: r.start_date,
      endDate: r.end_date || null,
      handledThrough: r.handled_through || null,
      doneDates: Array.isArray(r.done_dates) ? r.done_dates.slice() : [],
      updatedAt: r.updated_at || ""
    };
  }

  function fetchRecurring() {
    return api(REST + TABLES.recurring + "?order=start_date.asc").then(function (rows) {
      return rows.map(fromRecRow);
    }, function (err) {
      if (isMissingTable(err)) return null;
      throw err;
    });
  }

  function upsertRecurring(items) {
    if (!items.length) return Promise.resolve(null);
    return api(REST + TABLES.recurring + "?on_conflict=id", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates" },
      body: items.map(toRecRow)
    });
  }

  function deleteRecurring(id) {
    return api(REST + TABLES.recurring + "?id=eq." + encodeURIComponent(id), {
      method: "DELETE"
    });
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


  // ---- Change check ------------------------------------------------------
  // A few bytes per table instead of every row: the newest updated_at and
  // the row count. An insert or edit moves updated_at (the tables' touch
  // triggers set it), a delete lowers the count, so an unchanged marker
  // means unchanged data. Resolves to null when the server sent no count;
  // the caller must then pull everything.
  function fetchChangeMarker() {
    var parts = ["transactions", "budgets", "categories", "recurring"].map(function (key) {
      return api(REST + TABLES[key] + "?select=updated_at&order=updated_at.desc&limit=1", {
        headers: { "Prefer": "count=exact" },
        withCount: true
      }).then(function (r) {
        if (r.count === null) return null;
        var latest = r.data && r.data[0] ? r.data[0].updated_at : "";
        return key + ":" + r.count + ":" + latest;
      }, function (err) {
        // A recurring table that does not exist yet is a stable state.
        if (key === "recurring" && isMissingTable(err)) return "recurring:none";
        throw err;
      });
    });
    return Promise.all(parts).then(function (list) {
      return list.indexOf(null) === -1 ? list.join("|") : null;
    });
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
    upsertTransactions: upsertTransactions,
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
    // Recurring items
    fetchRecurring: fetchRecurring,
    upsertRecurring: upsertRecurring,
    deleteRecurring: deleteRecurring,
    isMissingTable: isMissingTable,
    // Change check
    fetchChangeMarker: fetchChangeMarker,
    // Realtime (polling fallback)
    subscribe: subscribe
  };
})(typeof self !== "undefined" ? self : this);
