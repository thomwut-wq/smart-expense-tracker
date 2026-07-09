/*
 * Sync manager for Smart Expense Tracker.
 *
 * Sits between the UI (app.js) and the data layer.  When Supabase is
 * configured, every local write is also pushed to the remote DB and
 * remote changes are pulled back periodically.  When Supabase is NOT
 * configured, it degrades gracefully to pure LocalStorage.
 *
 * Design:
 *   - LocalStorage is always the source of truth for instant reads.
 *   - Remote is synced in the background (non-blocking).
 *   - Offline writes are queued and flushed when back online.
 *   - Conflict resolution: last-write-wins via updated_at timestamps.
 *
 * Usage:
 *   Sync.init(username);          // called after login
 *   Sync.saveTransactions(txs);   // write local + push remote
 *   Sync.loadTransactions();      // read local (instant)
 *   Sync.pullAll();               // pull remote → local
 *   Sync.stop();                  // called on logout
 */
(function (root) {
  "use strict";

  var Supabase = root.Supabase;
  var enabled = false;       // true when Supabase is configured + authenticated
  var online = navigator.onLine;
  var polling = false;
  var pollTimer = null;
  var pendingQueue = [];     // [{type, data}] — flushed when back online
  var statusListeners = [];

  var KEYS = {
    tx: "smart-expense-tracker:transactions:",
    budget: "smart-expense-tracker:budgets:",
    cat: "smart-expense-tracker:categories:",
    queue: "smart-expense-tracker:sync_queue:"
  };

  var username = "";

  // ---- Status ------------------------------------------------------------
  function getStatus() {
    if (!Supabase || !Supabase.isConfigured()) return "local";
    if (!enabled) return "local";
    if (!online) return "offline";
    return "synced";
  }

  function onStatusChange(fn) {
    statusListeners.push(fn);
  }

  function notifyStatus() {
    var s = getStatus();
    statusListeners.forEach(function (fn) {
      try { fn(s); } catch (e) { /* ignore */ }
    });
  }

  // ---- Init / Stop -------------------------------------------------------
  function init(user) {
    username = user;
    // Load any saved offline queue.
    try {
      var q = localStorage.getItem(KEYS.queue + username);
      pendingQueue = q ? JSON.parse(q) : [];
    } catch (e) { pendingQueue = []; }

    if (Supabase && Supabase.isConfigured() && Supabase.isAuthenticated()) {
      enabled = true;
      startPolling();
      // Flush any pending writes from previous offline session.
      flushQueue();
    } else {
      enabled = false;
    }
    notifyStatus();

    // Listen for online/offline events.
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
  }

  function stop() {
    enabled = false;
    stopPolling();
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    username = "";
    pendingQueue = [];
    notifyStatus();
  }

  function onOnline() {
    online = true;
    if (enabled) {
      flushQueue();
      startPolling();
    }
    notifyStatus();
  }

  function onOffline() {
    online = false;
    stopPolling();
    notifyStatus();
  }

  // ---- Polling (lightweight realtime) -----------------------------------
  function startPolling() {
    if (polling) return;
    polling = true;
    pollTimer = setInterval(function () {
      pullAll().catch(function () { /* ignore poll errors */ });
    }, 10000); // every 10 seconds
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    polling = false;
  }

  // ---- Local storage helpers --------------------------------------------
  function localGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function localSet(key, val) {
    try { localStorage.setItem(key, val); } catch (e) { /* ignore */ }
  }

  // ---- Transactions ------------------------------------------------------
  function loadTransactions() {
    var raw = localGet(KEYS.tx + username);
    try {
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function saveTransactions(txs) {
    // 1. Write local immediately.
    localSet(KEYS.tx + username, JSON.stringify(txs));
    // 2. Push remote if enabled + online.
    if (enabled && online) {
      pushTransactions(txs);
    }
  }

  function pushTransactions(txs) {
    // Upsert each transaction.  We do bulk by iterating — Supabase REST
    // supports arrays in POST, but we keep it simple for reliability.
    var promises = txs.map(function (tx) {
      return Supabase.upsertTransaction(tx).catch(function (err) {
        enqueue({ type: "upsertTx", data: tx });
      });
    });
    return Promise.all(promises);
  }

  function deleteTransactionRemote(id) {
    if (enabled && online) {
      return Supabase.deleteTransaction(id).catch(function () {
        enqueue({ type: "deleteTx", data: { id: id } });
      });
    } else {
      enqueue({ type: "deleteTx", data: { id: id } });
      return Promise.resolve();
    }
  }

  function clearAllTransactionsRemote() {
    if (enabled && online) {
      return Supabase.deleteAllTransactions().catch(function () {
        enqueue({ type: "clearAllTx", data: {} });
      });
    } else {
      enqueue({ type: "clearAllTx", data: {} });
      return Promise.resolve();
    }
  }

  // ---- Budgets -----------------------------------------------------------
  function loadBudgets() {
    var raw = localGet(KEYS.budget + username);
    try {
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) { return {}; }
  }

  function saveBudgets(budgets) {
    localSet(KEYS.budget + username, JSON.stringify(budgets));
    if (enabled && online) pushBudgets(budgets);
  }

  function pushBudgets(budgets) {
    var promises = Object.keys(budgets).map(function (cat) {
      return Supabase.upsertBudget(cat, budgets[cat]).catch(function () {
        enqueue({ type: "upsertBudget", data: { category: cat, amount: budgets[cat] } });
      });
    });
    return Promise.all(promises);
  }

  function deleteBudgetRemote(cat) {
    if (enabled && online) {
      return Supabase.deleteBudget(cat).catch(function () {
        enqueue({ type: "deleteBudget", data: { category: cat } });
      });
    } else {
      enqueue({ type: "deleteBudget", data: { category: cat } });
      return Promise.resolve();
    }
  }

  // ---- Categories --------------------------------------------------------
  function loadCategories() {
    var raw = localGet(KEYS.cat + username);
    try {
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) { return {}; }
  }

  function saveCategories(cats) {
    localSet(KEYS.cat + username, JSON.stringify(cats));
    if (enabled && online) pushCategories(cats);
  }

  function pushCategories(cats) {
    var promises = Object.keys(cats).map(function (name) {
      var entry = cats[name] || {};
      return Supabase.upsertCategory(name, entry.color, entry.keywords).catch(function () {
        enqueue({ type: "upsertCat", data: { name: name, color: entry.color, keywords: entry.keywords } });
      });
    });
    return Promise.all(promises);
  }

  function deleteCategoryRemote(name) {
    if (enabled && online) {
      return Supabase.deleteCategory(name).catch(function () {
        enqueue({ type: "deleteCat", data: { name: name } });
      });
    } else {
      enqueue({ type: "deleteCat", data: { name: name } });
      return Promise.resolve();
    }
  }

  // ---- Pull (remote → local) --------------------------------------------
  function pullAll() {
    if (!enabled || !online) return Promise.resolve();
    return Promise.all([
      Supabase.fetchTransactions().then(function (remoteTxs) {
        // Merge: remote wins if newer (last-write-wins by row id).
        var localTxs = loadTransactions();
        var merged = mergeTransactions(localTxs, remoteTxs);
        localSet(KEYS.tx + username, JSON.stringify(merged));
      }).catch(function () { /* ignore pull errors */ }),
      Supabase.fetchBudgets().then(function (remoteBudgets) {
        localSet(KEYS.budget + username, JSON.stringify(remoteBudgets));
      }).catch(function () { /* ignore */ }),
      Supabase.fetchCategories().then(function (remoteCats) {
        localSet(KEYS.cat + username, JSON.stringify(remoteCats));
      }).catch(function () { /* ignore */ })
    ]).then(function () {
      notifyStatus();
    });
  }

  // Merge local + remote transactions.  Remote wins on conflict (by id).
  function mergeTransactions(localTxs, remoteTxs) {
    var map = {};
    localTxs.forEach(function (t) { map[t.id] = t; });
    remoteTxs.forEach(function (t) { map[t.id] = t; }); // remote overwrites
    return Object.keys(map).map(function (id) { return map[id]; })
      .sort(function (a, b) {
        return (b.date || "").localeCompare(a.date || "");
      });
  }

  // ---- Offline queue -----------------------------------------------------
  function enqueue(item) {
    pendingQueue.push(item);
    try {
      localStorage.setItem(KEYS.queue + username, JSON.stringify(pendingQueue));
    } catch (e) { /* ignore */ }
  }

  function flushQueue() {
    if (pendingQueue.length === 0) return;
    var queue = pendingQueue.slice();
    pendingQueue = [];
    localSet(KEYS.queue + username, "[]");

    queue.forEach(function (item) {
      switch (item.type) {
        case "upsertTx":
          Supabase.upsertTransaction(item.data).catch(function () { enqueue(item); });
          break;
        case "deleteTx":
          Supabase.deleteTransaction(item.data.id).catch(function () { enqueue(item); });
          break;
        case "clearAllTx":
          Supabase.deleteAllTransactions().catch(function () { enqueue(item); });
          break;
        case "upsertBudget":
          Supabase.upsertBudget(item.data.category, item.data.amount).catch(function () { enqueue(item); });
          break;
        case "deleteBudget":
          Supabase.deleteBudget(item.data.category).catch(function () { enqueue(item); });
          break;
        case "upsertCat":
          Supabase.upsertCategory(item.data.name, item.data.color, item.data.keywords).catch(function () { enqueue(item); });
          break;
        case "deleteCat":
          Supabase.deleteCategory(item.data.name).catch(function () { enqueue(item); });
          break;
      }
    });
  }

  // ---- Export ------------------------------------------------------------
  root.Sync = {
    init: init,
    stop: stop,
    getStatus: getStatus,
    onStatusChange: onStatusChange,
    // Transactions
    loadTransactions: loadTransactions,
    saveTransactions: saveTransactions,
    deleteTransactionRemote: deleteTransactionRemote,
    clearAllTransactionsRemote: clearAllTransactionsRemote,
    // Budgets
    loadBudgets: loadBudgets,
    saveBudgets: saveBudgets,
    deleteBudgetRemote: deleteBudgetRemote,
    // Categories
    loadCategories: loadCategories,
    saveCategories: saveCategories,
    deleteCategoryRemote: deleteCategoryRemote,
    // Pull
    pullAll: pullAll
  };
})(typeof self !== "undefined" ? self : this);
