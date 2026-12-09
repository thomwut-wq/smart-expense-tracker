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
 *   - Only changed transactions are pushed, in a single request.
 *   - Offline writes are queued and flushed when back online.
 *   - Transactions: remote wins on conflict.  We remember which ids have
 *     reached the server ("synced ids") so a row missing from the server
 *     can be told apart: synced before → deleted elsewhere, drop it;
 *     never synced → local-only, keep it and upload it.
 *   - Ids deleted locally but not yet deleted remotely are kept as
 *     tombstones so a pull cannot bring them back.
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
  var lastError = null;      // message of the most recent failed remote call
  var statusListeners = [];
  var changeMarker = null;   // remote change marker as of the last full pull

  var KEYS = {
    tx: "smart-expense-tracker:transactions:",
    budget: "smart-expense-tracker:budgets:",
    cat: "smart-expense-tracker:categories:",
    rec: "smart-expense-tracker:recurring:",
    recSynced: "smart-expense-tracker:recurring_synced:",
    recDeleted: "smart-expense-tracker:recurring_deleted:",
    queue: "smart-expense-tracker:sync_queue:",
    synced: "smart-expense-tracker:sync_ids:",
    deleted: "smart-expense-tracker:sync_deleted:"
  };

  var username = "";

  // ---- Status ------------------------------------------------------------
  // local   — Supabase not configured or not signed in remotely
  // offline — browser is offline; writes are queued
  // error   — the last remote call failed (see getLastError)
  // pending — writes are queued but no error has been seen
  // synced  — everything has reached Supabase
  function getStatus() {
    if (!Supabase || !Supabase.isConfigured()) return "local";
    if (!enabled) return "local";
    if (!online) return "offline";
    if (lastError) return "error";
    if (pendingQueue.length > 0) return "pending";
    return "synced";
  }

  function getPendingCount() { return pendingQueue.length; }
  function getLastError() { return lastError; }

  function onStatusChange(fn) {
    statusListeners.push(fn);
  }

  // Called after a pull that changed local data, with
  // { transactions, budgets, categories } booleans, so the UI can re-render
  // just what changed. One listener per session; stop() clears it.
  var dataChangeListener = null;
  function onDataChange(fn) {
    dataChangeListener = fn;
  }

  function notifyStatus() {
    var s = getStatus();
    statusListeners.forEach(function (fn) {
      try { fn(s); } catch (e) { /* ignore */ }
    });
  }

  function recordError(err) {
    lastError = (err && err.message) || String(err || "Sync failed");
    notifyStatus();
  }

  function recordSuccess() {
    if (lastError) {
      lastError = null;
      notifyStatus();
    }
  }

  // ---- Init / Stop -------------------------------------------------------
  function init(user) {
    username = user;
    lastError = null;
    // Load any saved offline queue.
    try {
      var q = localStorage.getItem(KEYS.queue + username);
      pendingQueue = q ? JSON.parse(q) : [];
    } catch (e) { pendingQueue = []; }

    changeMarker = null;
    if (Supabase && Supabase.isConfigured() && Supabase.isAuthenticated()) {
      enabled = true;
      if (!isHidden()) startPolling();
      // Flush any pending writes from previous offline session.
      flushQueue();
    } else {
      enabled = false;
    }
    notifyStatus();

    // Listen for online/offline events.
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
  }

  function stop() {
    enabled = false;
    stopPolling();
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    if (typeof document !== "undefined" && document.removeEventListener) {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    username = "";
    changeMarker = null;
    pendingQueue = [];
    lastError = null;
    dataChangeListener = null;
    notifyStatus();
  }

  function onOnline() {
    online = true;
    if (enabled) {
      flushQueue();
      if (!isHidden()) startPolling();
    }
    notifyStatus();
  }

  // A hidden tab does not poll: nobody is looking, and each poll costs
  // Supabase egress. Coming back checks for changes right away.
  function isHidden() {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  }

  function onVisibilityChange() {
    if (isHidden()) {
      stopPolling();
    } else if (enabled && online) {
      poll().catch(function () { /* ignore poll errors */ });
      startPolling();
    }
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
      poll().catch(function () { /* ignore poll errors */ });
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

  // Persisted id sets (stored as { id: true } maps).
  function loadIdSet(prefix) {
    try {
      var obj = JSON.parse(localGet(prefix + username) || "{}");
      return obj && typeof obj === "object" ? obj : {};
    } catch (e) { return {}; }
  }
  function saveIdSet(prefix, set) {
    localSet(prefix + username, JSON.stringify(set));
  }
  function updateIdSet(prefix, ids, present) {
    var set = loadIdSet(prefix);
    ids.forEach(function (id) {
      if (present) set[id] = true; else delete set[id];
    });
    saveIdSet(prefix, set);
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
    var previous = loadTransactions();
    // 1. Write local immediately.
    localSet(KEYS.tx + username, JSON.stringify(txs));
    if (!enabled) return;
    // 2. Work out which rows are new, edited, or never reached the server.
    var before = {};
    previous.forEach(function (t) { before[t.id] = JSON.stringify(t); });
    var synced = loadIdSet(KEYS.synced);
    var changed = txs.filter(function (t) {
      return before[t.id] !== JSON.stringify(t) || !synced[t.id];
    });
    if (changed.length === 0) return;
    // 3. Push them, or queue them while offline.
    if (online) {
      pushTransactions(changed);
    } else {
      changed.forEach(function (tx) { enqueue({ type: "upsertTx", data: tx }); });
    }
  }

  // Ids of rows whose upload is in flight. A pull that lands meanwhile still
  // sees the server's old copy and must not put it back over the local edit.
  var uploading = {};
  function markUploading(txs, on) {
    txs.forEach(function (t) {
      uploading[t.id] = (uploading[t.id] || 0) + (on ? 1 : -1);
      if (uploading[t.id] <= 0) delete uploading[t.id];
    });
  }

  // One request for the whole batch; on failure every row is queued.
  function pushTransactions(txs) {
    markUploading(txs, true);
    return Supabase.upsertTransactions(txs).then(function () {
      markUploading(txs, false);
      updateIdSet(KEYS.synced, txs.map(function (t) { return t.id; }), true);
      recordSuccess();
    }).catch(function (err) {
      markUploading(txs, false);
      txs.forEach(function (tx) { enqueue({ type: "upsertTx", data: tx }); });
      recordError(err);
    });
  }

  function confirmDeleted(ids) {
    updateIdSet(KEYS.deleted, ids, false);
    updateIdSet(KEYS.synced, ids, false);
  }

  function deleteTransactionRemote(id) {
    updateIdSet(KEYS.deleted, [id], true);
    if (enabled && online) {
      return Supabase.deleteTransaction(id).then(function () {
        confirmDeleted([id]);
        recordSuccess();
      }).catch(function (err) {
        enqueue({ type: "deleteTx", data: { id: id } });
        recordError(err);
      });
    } else {
      enqueue({ type: "deleteTx", data: { id: id } });
      return Promise.resolve();
    }
  }

  function clearAllTransactionsRemote() {
    // Everything that has reached the server becomes a tombstone until the
    // delete is confirmed, so a pull in between cannot restore it.
    var synced = Object.keys(loadIdSet(KEYS.synced));
    updateIdSet(KEYS.deleted, synced, true);
    if (enabled && online) {
      return Supabase.deleteAllTransactions().then(function () {
        confirmDeleted(synced);
        recordSuccess();
      }).catch(function (err) {
        enqueue({ type: "clearAllTx", data: { ids: synced } });
        recordError(err);
      });
    } else {
      enqueue({ type: "clearAllTx", data: { ids: synced } });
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
      return Supabase.upsertBudget(cat, budgets[cat]).then(recordSuccess, function (err) {
        enqueue({ type: "upsertBudget", data: { category: cat, amount: budgets[cat] } });
        recordError(err);
      });
    });
    return Promise.all(promises);
  }

  function deleteBudgetRemote(cat) {
    if (enabled && online) {
      return Supabase.deleteBudget(cat).then(recordSuccess, function (err) {
        enqueue({ type: "deleteBudget", data: { category: cat } });
        recordError(err);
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
      return Supabase.upsertCategory(name, entry.color, entry.keywords).then(recordSuccess, function (err) {
        enqueue({ type: "upsertCat", data: { name: name, color: entry.color, keywords: entry.keywords } });
        recordError(err);
      });
    });
    return Promise.all(promises);
  }

  function deleteCategoryRemote(name) {
    if (enabled && online) {
      return Supabase.deleteCategory(name).then(recordSuccess, function (err) {
        enqueue({ type: "deleteCat", data: { name: name } });
        recordError(err);
      });
    } else {
      enqueue({ type: "deleteCat", data: { name: name } });
      return Promise.resolve();
    }
  }

  // ---- Recurring items ---------------------------------------------------
  // Like transactions, an item that never reached the server (offline, or
  // created before the table existed) is kept on pull and uploaded; one
  // that was synced and is now gone was deleted on another device.
  function loadRecurring() {
    try {
      var list = JSON.parse(localGet(KEYS.rec + username) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveRecurring(items, changedIds) {
    localSet(KEYS.rec + username, JSON.stringify(items));
    if (!enabled) return Promise.resolve();
    var changed = changedIds ? items.filter(function (it) {
      return changedIds.indexOf(it.id) !== -1;
    }) : items;
    if (!changed.length) return Promise.resolve();
    if (!online) {
      changed.forEach(function (it) { enqueue({ type: "upsertRec", data: it }); });
      return Promise.resolve();
    }
    return pushRecurring(changed);
  }

  function pushRecurring(items) {
    return Supabase.upsertRecurring(items).then(function () {
      updateIdSet(KEYS.recSynced, items.map(function (it) { return it.id; }), true);
      recordSuccess();
    }, function (err) {
      if (Supabase.isMissingTable(err)) return; // kept locally until the table exists
      items.forEach(function (it) { enqueue({ type: "upsertRec", data: it }); });
      recordError(err);
    });
  }

  function confirmRecurringDeleted(id) {
    updateIdSet(KEYS.recDeleted, [id], false);
    updateIdSet(KEYS.recSynced, [id], false);
  }

  function deleteRecurringRemote(id) {
    if (!enabled) return Promise.resolve();
    updateIdSet(KEYS.recDeleted, [id], true);
    if (!online) {
      enqueue({ type: "deleteRec", data: { id: id } });
      return Promise.resolve();
    }
    return runDeleteRecurring(id).catch(function (err) {
      enqueue({ type: "deleteRec", data: { id: id } });
      recordError(err);
    });
  }

  function runDeleteRecurring(id) {
    return Supabase.deleteRecurring(id).then(function () {
      confirmRecurringDeleted(id);
      recordSuccess();
    }, function (err) {
      if (Supabase.isMissingTable(err)) { confirmRecurringDeleted(id); return; }
      throw err;
    });
  }

  function mergeRecurring(localItems, remoteItems) {
    var synced = loadIdSet(KEYS.recSynced);
    var deleted = loadIdSet(KEYS.recDeleted);
    var queued = {};
    pendingQueue.forEach(function (q) { if (q.type === "upsertRec") queued[q.data.id] = true; });
    var map = {};
    var remoteIds = {};
    remoteItems.forEach(function (it) {
      remoteIds[it.id] = true;
      if (!deleted[it.id]) map[it.id] = it;
    });
    var unsynced = [];
    localItems.forEach(function (it) {
      if (remoteIds[it.id]) {
        if (queued[it.id]) map[it.id] = it;
      } else if (!synced[it.id] || queued[it.id]) {
        map[it.id] = it;
        if (!queued[it.id]) unsynced.push(it);
      }
    });
    saveIdSet(KEYS.recSynced, remoteIds);
    Object.keys(deleted).forEach(function (id) { if (!remoteIds[id]) delete deleted[id]; });
    saveIdSet(KEYS.recDeleted, deleted);
    var order = localItems.map(function (it) { return it.id; });
    var merged = Object.keys(map).map(function (id) { return map[id]; }).sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia === -1) ia = order.length;
      if (ib === -1) ib = order.length;
      return ia - ib || String(a.name).localeCompare(String(b.name));
    });
    return { merged: merged, unsynced: unsynced };
  }

  // ---- Pull (remote → local) --------------------------------------------
  // The change marker is read before the data, so a change that lands in
  // between shows up as a new marker on the next poll.
  function fetchMarker() {
    if (!Supabase.fetchChangeMarker) return Promise.resolve(null);
    return Supabase.fetchChangeMarker().catch(function () { return null; });
  }

  // Pull everything: at sign-in and whenever a poll sees a change.
  function pullAll() {
    if (!enabled || !online) return Promise.resolve();
    return fetchMarker().then(pullEverything);
  }

  // A poll downloads the tables only when the change marker moved, so an
  // idle session costs a few bytes per poll instead of every row.
  function poll() {
    if (!enabled || !online) return Promise.resolve();
    return fetchMarker().then(function (marker) {
      if (marker !== null && marker === changeMarker) {
        recordSuccess();
        notifyStatus();
        return;
      }
      return pullEverything(marker);
    });
  }

  function pullEverything(marker) {
    var before = {
      transactions: localGet(KEYS.tx + username),
      budgets: localGet(KEYS.budget + username),
      categories: localGet(KEYS.cat + username),
      recurring: localGet(KEYS.rec + username)
    };
    return Promise.all([
      Supabase.fetchTransactions().then(function (remoteTxs) {
        var result = mergeTransactions(loadTransactions(), remoteTxs);
        localSet(KEYS.tx + username, JSON.stringify(result.merged));
        recordSuccess();
        if (result.unsynced.length) return pushTransactions(result.unsynced);
      }).catch(recordError),
      Supabase.fetchBudgets().then(function (remoteBudgets) {
        localSet(KEYS.budget + username, JSON.stringify(remoteBudgets));
      }).catch(recordError),
      Supabase.fetchCategories().then(function (remoteCats) {
        localSet(KEYS.cat + username, JSON.stringify(remoteCats));
      }).catch(recordError),
      Supabase.fetchRecurring().then(function (remoteItems) {
        if (remoteItems === null) return; // table not created yet
        var result = mergeRecurring(loadRecurring(), remoteItems);
        localSet(KEYS.rec + username, JSON.stringify(result.merged));
        if (result.unsynced.length) return pushRecurring(result.unsynced);
      }).catch(recordError)
    ]).then(function () {
      // Only trust the marker when the whole pull succeeded.
      changeMarker = lastError ? null : marker;
      notifyStatus();
      var changed = {
        transactions: localGet(KEYS.tx + username) !== before.transactions,
        budgets: localGet(KEYS.budget + username) !== before.budgets,
        categories: localGet(KEYS.cat + username) !== before.categories,
        recurring: localGet(KEYS.rec + username) !== before.recurring
      };
      if (dataChangeListener &&
          (changed.transactions || changed.budgets || changed.categories || changed.recurring)) {
        try { dataChangeListener(changed); } catch (e) { /* ignore */ }
      }
    });
  }

  // Merge local + remote transactions.  Remote wins on conflict (by id),
  // except for rows with a queued local edit.  Returns the merged list and
  // the local-only rows that still need uploading.
  function mergeTransactions(localTxs, remoteTxs) {
    var synced = loadIdSet(KEYS.synced);
    var deleted = loadIdSet(KEYS.deleted);
    var queuedEdits = {};
    pendingQueue.forEach(function (item) {
      if (item.type === "upsertTx") queuedEdits[item.data.id] = true;
    });
    Object.keys(uploading).forEach(function (id) { queuedEdits[id] = true; });

    var map = {};
    var remoteIds = {};
    remoteTxs.forEach(function (t) {
      remoteIds[t.id] = true;
      if (!deleted[t.id]) map[t.id] = t;
    });
    var unsynced = [];
    localTxs.forEach(function (t) {
      if (remoteIds[t.id]) {
        if (queuedEdits[t.id]) map[t.id] = t;
      } else if (!synced[t.id] || queuedEdits[t.id]) {
        // Never reached the server (or edit still queued): keep it.
        map[t.id] = t;
        if (!queuedEdits[t.id]) unsynced.push(t);
      }
      // Otherwise it was synced before and is now gone: deleted elsewhere.
    });

    // What the server holds is, by definition, synced.  Tombstones the
    // server no longer has are done.
    var nextSynced = {};
    Object.keys(remoteIds).forEach(function (id) { nextSynced[id] = true; });
    saveIdSet(KEYS.synced, nextSynced);
    Object.keys(deleted).forEach(function (id) {
      if (!remoteIds[id]) delete deleted[id];
    });
    saveIdSet(KEYS.deleted, deleted);

    var merged = Object.keys(map).map(function (id) { return map[id]; })
      .sort(function (a, b) {
        return (b.date || "").localeCompare(a.date || "");
      });
    return { merged: merged, unsynced: unsynced };
  }

  // ---- Offline queue -----------------------------------------------------
  function enqueue(item) {
    pendingQueue.push(item);
    try {
      localStorage.setItem(KEYS.queue + username, JSON.stringify(pendingQueue));
    } catch (e) { /* ignore */ }
    notifyStatus();
  }

  function flushQueue() {
    if (pendingQueue.length === 0) return Promise.resolve();
    var queue = pendingQueue.slice();
    pendingQueue = [];
    localSet(KEYS.queue + username, "[]");
    lastError = null;

    // Collapse queued transaction upserts into one batched request
    // (last edit per id wins).
    var upserts = {};
    var recUpserts = {};
    var others = [];
    queue.forEach(function (item) {
      if (item.type === "upsertTx") upserts[item.data.id] = item.data;
      else if (item.type === "upsertRec") recUpserts[item.data.id] = item.data;
      else others.push(item);
    });
    var recItems = Object.keys(recUpserts).map(function (id) { return recUpserts[id]; });
    var txs = Object.keys(upserts).map(function (id) { return upserts[id]; });

    var jobs = others.map(function (item) {
      var run;
      switch (item.type) {
        case "deleteTx":
          run = Supabase.deleteTransaction(item.data.id).then(function () {
            confirmDeleted([item.data.id]);
          });
          break;
        case "clearAllTx":
          run = Supabase.deleteAllTransactions().then(function () {
            confirmDeleted(item.data.ids || []);
          });
          break;
        case "upsertBudget":
          run = Supabase.upsertBudget(item.data.category, item.data.amount);
          break;
        case "deleteBudget":
          run = Supabase.deleteBudget(item.data.category);
          break;
        case "upsertCat":
          run = Supabase.upsertCategory(item.data.name, item.data.color, item.data.keywords);
          break;
        case "deleteCat":
          run = Supabase.deleteCategory(item.data.name);
          break;
        case "deleteRec":
          run = runDeleteRecurring(item.data.id);
          break;
        default:
          return Promise.resolve();
      }
      return run.catch(function (err) {
        enqueue(item);
        recordError(err);
      });
    });
    if (txs.length) jobs.push(pushTransactions(txs));
    if (recItems.length) jobs.push(pushRecurring(recItems));
    return Promise.all(jobs).then(notifyStatus);
  }

  // ---- Export ------------------------------------------------------------
  root.Sync = {
    init: init,
    stop: stop,
    getStatus: getStatus,
    getPendingCount: getPendingCount,
    getLastError: getLastError,
    onStatusChange: onStatusChange,
    onDataChange: onDataChange,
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
    // Recurring items
    loadRecurring: loadRecurring,
    saveRecurring: saveRecurring,
    deleteRecurringRemote: deleteRecurringRemote,
    // Pull / queue
    pullAll: pullAll,
    poll: poll,
    flushQueue: flushQueue
  };
})(typeof self !== "undefined" ? self : this);
