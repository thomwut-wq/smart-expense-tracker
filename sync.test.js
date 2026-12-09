/*
 * Tests for supabase.js + sync.js + auth.js against a fake Supabase server.
 * The browser scripts are loaded into a vm context with stubbed fetch,
 * localStorage and window.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const URL_ = "https://demo.supabase.co";
const KEY = "sb_publishable_test";

function memoryStorage() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    _data: data
  };
}

const TABLE_PREFIX = "smart_expense_tracker_";

// Minimal PostgREST/GoTrue imitation: 201/204 with empty bodies, like the real thing.
function fakeServer(opts) {
  opts = opts || {};
  const server = {
    calls: [],
    tables: { transactions: {}, budgets: {}, categories: {}, recurring: {} },
    users: {},
    validTokens: new Set(),
    tokenSeq: 0,
    failNext: 0,
    clock: 0
  };
  if (opts.noRecurringTable) delete server.tables.recurring;
  // Stand-in for the updated_at triggers: every write gets a later stamp.
  server.stamp = () => "2026-12-08T00:00:00." + String(++server.clock).padStart(6, "0") + "Z";
  function issue(user) {
    const access = "at-" + (++server.tokenSeq);
    const refresh = "rt-" + server.tokenSeq;
    server.validTokens.add(access);
    user.refresh = refresh;
    return { access_token: access, refresh_token: refresh, user: { id: user.id } };
  }
  function reply(status, body, replyHeaders) {
    const text = body === undefined ? "" : JSON.stringify(body);
    const h = replyHeaders || {};
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status: status,
      headers: { get: (n) => (n in h ? h[n] : null) },
      text: () => Promise.resolve(text),
      json: () => Promise.resolve(JSON.parse(text))
    });
  }
  server.fetch = function (url, init) {
    init = init || {};
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    const headers = init.headers || {};
    const u = new URL(url);
    server.calls.push({ method, path: u.pathname, search: u.search, body, headers });

    if (u.pathname === "/auth/v1/signup") {
      const email = body.email;
      if (server.users[email]) return reply(422, { msg: "User already registered" });
      const user = { id: "uid-" + Object.keys(server.users).length, password: body.password };
      server.users[email] = user;
      if (opts.confirmEmail) return reply(200, { id: user.id });
      return reply(200, issue(user));
    }
    if (u.pathname === "/auth/v1/token") {
      const grant = u.searchParams.get("grant_type");
      if (grant === "password") {
        const user = server.users[body.email];
        if (!user || user.password !== body.password) return reply(400, { error_description: "Invalid login credentials" });
        if (opts.confirmEmail) return reply(400, { msg: "Email not confirmed" });
        return reply(200, issue(user));
      }
      if (grant === "refresh_token") {
        const user = Object.values(server.users).find((x) => x.refresh === body.refresh_token);
        if (!user) return reply(400, { msg: "Invalid Refresh Token" });
        return reply(200, issue(user));
      }
    }
    if (u.pathname.startsWith("/rest/v1/")) {
      if (server.failNext > 0) { server.failNext--; return reply(500, { message: "boom" }); }
      const token = (headers.Authorization || "").replace("Bearer ", "");
      if (!server.validTokens.has(token)) return reply(401, { message: "JWT expired" });
      // Tables live under the repo prefix in the shared project; anything
      // else does not exist, as PostgREST would answer.
      const fullName = u.pathname.slice("/rest/v1/".length);
      const name = fullName.startsWith(TABLE_PREFIX) ? fullName.slice(TABLE_PREFIX.length) : null;
      const table = name && server.tables[name];
      if (!table) return reply(404, { message: "relation \"public." + fullName + "\" does not exist" });
      const keyCols = {
        transactions: ["id"],
        budgets: ["user_id", "category"],
        categories: ["user_id", "name"],
        recurring: ["id"]
      }[name];
      if (method === "GET") {
        const rows = Object.values(table);
        if (u.searchParams.get("limit") === "1") {
          // Change check: newest updated_at plus the row count, which
          // PostgREST sends in Content-Range for Prefer: count=exact.
          const latest = rows.map((r) => r.updated_at).sort().pop();
          const range = rows.length ? "0-0/" + rows.length : "*/0";
          const sendCount = headers.Prefer === "count=exact" && !opts.noCountHeader;
          return reply(200, latest ? [{ updated_at: latest }] : [], sendCount ? { "Content-Range": range } : {});
        }
        return reply(200, rows);
      }
      if (method === "POST") {
        const onConflict = u.searchParams.get("on_conflict");
        const conflictCols = onConflict ? onConflict.split(",") : ["id"];
        const rows = Array.isArray(body) ? body : [body];
        for (const row of rows) {
          // Mirror Postgres: a unique violation on a column set other than
          // the conflict target is a 409.
          if (conflictCols.join() !== keyCols.join()) {
            const k = keyCols.map((c) => row[c]).join("|");
            if (table[k]) return reply(409, { message: "duplicate key value violates unique constraint" });
          }
          table[keyCols.map((c) => row[c]).join("|")] = Object.assign({}, row, { updated_at: server.stamp() });
        }
        return reply(201);
      }
      if (method === "DELETE") {
        for (const [k, row] of Object.entries(table)) {
          let match = true;
          u.searchParams.forEach((v, col) => {
            if (v.startsWith("eq.") && String(row[col]) !== v.slice(3)) match = false;
          });
          if (match) delete table[k];
        }
        return reply(204);
      }
    }
    return reply(404, { message: "not found" });
  };
  return server;
}

function loadApp(server) {
  const storage = memoryStorage();
  const listeners = {};
  const docListeners = {};
  const timers = new Set();
  let timerSeq = 0;
  const ctx = {
    fetch: server.fetch,
    localStorage: storage,
    navigator: { onLine: true },
    setInterval: () => { const id = ++timerSeq; timers.add(id); return id; },
    clearInterval: (id) => { timers.delete(id); },
    _timers: timers,
    document: {
      visibilityState: "visible",
      addEventListener: (n, fn) => { docListeners[n] = fn; },
      removeEventListener: (n, fn) => { if (docListeners[n] === fn) delete docListeners[n]; }
    },
    _setVisibility: (state) => {
      ctx.document.visibilityState = state;
      if (docListeners.visibilitychange) docListeners.visibilitychange();
    },
    console,
    URL,
    TextEncoder,
    crypto: globalThis.crypto,
    addEventListener: (n, fn) => { listeners[n] = fn; },
    removeEventListener: () => {}
  };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ["supabase.js", "sync.js", "auth.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, f), "utf8"), ctx, { filename: f });
  }
  ctx.Supabase.init(URL_, KEY);
  return ctx;
}

const flush = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 20; i++) await flush(); }

async function loggedIn(opts) {
  const server = fakeServer(opts);
  const app = loadApp(server);
  const r = await app.ExpenseAuth.register("alice", "secret123");
  assert.ok(r.ok, "register should succeed: " + r.error);
  app.Sync.init("alice");
  return { server, app };
}

function tx(id, amount) {
  return { id, type: "expense", amount: amount || 100, category: "Food", description: "x" + id, date: "2026-12-01" };
}

function queue(app) {
  return JSON.parse(app.localStorage.getItem("smart-expense-tracker:sync_queue:alice") || "[]");
}

// ---- A: empty 201/204 responses must count as success -------------------
test("A: successful upsert and delete are not queued as failures", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("t1")]);
  await settle();
  assert.ok(server.tables.transactions.t1, "row stored remotely");
  app.Sync.saveTransactions([]);
  await app.Sync.deleteTransactionRemote("t1");
  await settle();
  assert.strictEqual(server.tables.transactions.t1, undefined);
  assert.deepStrictEqual(queue(app), []);
});

// ---- B: budgets/categories upsert on their unique keys ------------------
test("B: updating an existing budget and category does not 409", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveBudgets({ Food: 1000 });
  await settle();
  app.Sync.saveBudgets({ Food: 2000 });
  app.Sync.saveCategories({ Pets: { color: "#000", keywords: ["dog"] } });
  await settle();
  app.Sync.saveCategories({ Pets: { color: "#fff", keywords: ["cat"] } });
  await settle();
  assert.strictEqual(Object.values(server.tables.budgets)[0].limit_amount, 2000);
  assert.strictEqual(Object.values(server.tables.categories)[0].color, "#fff");
  assert.deepStrictEqual(queue(app), []);
});

// ---- C: expired access token is refreshed and the request retried -------
test("C: expired access token is refreshed transparently", async () => {
  const { server, app } = await loggedIn();
  server.validTokens.clear(); // every issued access token has expired
  app.Sync.saveTransactions([tx("t1")]);
  await settle();
  assert.ok(server.tables.transactions.t1, "write succeeded after refresh");
  assert.ok(server.calls.some((c) => c.search === "?grant_type=refresh_token"));
  assert.deepStrictEqual(queue(app), []);
});

test("C: refresh token survives a page reload", async () => {
  const { server, app } = await loggedIn();
  const app2 = loadApp(server);
  app2.localStorage._data && Object.assign(app2.localStorage._data, app.localStorage._data);
  app2.Supabase.restoreSession();
  server.validTokens.clear();
  const rows = await app2.Supabase.fetchTransactions();
  assert.deepStrictEqual(Array.from(rows), []);
});

// ---- D: only changed transactions are pushed, in a single request --------
test("D: saving pushes only changed rows in one request", async () => {
  const { server, app } = await loggedIn();
  const many = [];
  for (let i = 0; i < 50; i++) many.push(tx("t" + i));
  app.Sync.saveTransactions(many);
  await settle();
  const before = server.calls.length;
  app.Sync.saveTransactions(many.concat([tx("new")]));
  await settle();
  const posts = server.calls.slice(before).filter((c) => c.method === "POST");
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].body.length, 1);
  assert.strictEqual(posts[0].body[0].id, "new");
});

// ---- E: rows deleted on another device do not come back ------------------
test("E: pull drops rows deleted remotely, keeps never-synced local rows", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("a"), tx("b")]);
  await settle();
  // Another device deletes "a".
  delete server.tables.transactions.a;
  await app.Sync.pullAll();
  const ids = Array.from(app.Sync.loadTransactions(), (t) => t.id).sort();
  assert.deepStrictEqual(ids, ["b"]);
});

test("E: a pending local delete is not undone by a pull", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("a")]);
  await settle();
  server.failNext = 1; // delete request fails → queued
  app.Sync.saveTransactions([]);
  await app.Sync.deleteTransactionRemote("a");
  await app.Sync.pullAll();
  assert.strictEqual(app.Sync.loadTransactions().length, 0);
});

test("E: local rows created before sync was enabled are kept and uploaded", async () => {
  const server = fakeServer();
  const app = loadApp(server);
  await app.ExpenseAuth.register("alice", "secret123");
  app.localStorage.setItem("smart-expense-tracker:transactions:alice", JSON.stringify([tx("old")]));
  app.Sync.init("alice");
  await app.Sync.pullAll();
  await settle();
  assert.deepStrictEqual(Array.from(app.Sync.loadTransactions(), (t) => t.id), ["old"]);
  assert.ok(server.tables.transactions.old, "uploaded");
});

// ---- F: Supabase sign-up failures are reported, not hidden -----------------
test("F: register reports Supabase failure instead of creating a local-only account", async () => {
  const server = fakeServer();
  server.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
  const app = loadApp(server);
  const r = await app.ExpenseAuth.register("bob", "secret123");
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /Failed to fetch/);
  assert.deepStrictEqual(Object.keys(app.ExpenseAuth._loadUsers()), []);
});

test("F: register reports when Supabase requires email confirmation", async () => {
  const server = fakeServer({ confirmEmail: true });
  const app = loadApp(server);
  const r = await app.ExpenseAuth.register("bob", "secret123");
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /confirm/i);
});

// ---- H: status reflects failures and pending writes --------------------
test("H: status shows error with pending count after a failed write", async () => {
  const { server, app } = await loggedIn();
  assert.strictEqual(app.Sync.getStatus(), "synced");
  server.failNext = 1;
  app.Sync.saveTransactions([tx("t1")]);
  await settle();
  assert.strictEqual(app.Sync.getStatus(), "error");
  assert.strictEqual(app.Sync.getPendingCount(), 1);
  assert.match(app.Sync.getLastError(), /boom/);
  await app.Sync.flushQueue();
  await settle();
  assert.strictEqual(app.Sync.getStatus(), "synced");
  assert.strictEqual(app.Sync.getPendingCount(), 0);
});

test("sign-up uses a reserved .invalid email domain that can never receive mail", async () => {
  const server = fakeServer();
  const app = loadApp(server);
  const r = await app.ExpenseAuth.register("Bob", "secret123");
  assert.strictEqual(r.ok, true);
  const signup = server.calls.find((c) => c.path === "/auth/v1/signup");
  assert.strictEqual(signup.body.email, "bob@smart-expense-tracker.invalid");
});

// ---- Background poll refreshes the UI only when data changed -------------
test("pullAll reports which data changed so the UI can re-render", async () => {
  const { server, app } = await loggedIn();
  await app.Sync.pullAll();
  const seen = [];
  app.Sync.onDataChange((changed) => seen.push(changed));

  // Another device adds a row.
  const userId = app.Supabase.getUserId();
  server.tables.transactions.r1 = Object.assign(tx("r1"), { user_id: userId, tx_date: "2026-12-01" });
  await app.Sync.pullAll();
  assert.strictEqual(seen.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(seen[0])), { transactions: true, budgets: false, categories: false, recurring: false });

  // Nothing new: no callback, so forms being edited are left alone.
  await app.Sync.pullAll();
  assert.strictEqual(seen.length, 1);

  // Logging out drops the listener.
  app.Sync.stop();
  app.Sync.init("alice");
  server.tables.transactions.r2 = Object.assign(tx("r2"), { user_id: userId, tx_date: "2026-12-01" });
  await app.Sync.pullAll();
  assert.strictEqual(seen.length, 1);
});

// ---- Page load with a saved session --------------------------------------
test("after a reload, the first pull runs right away and reports Synced", async () => {
  const { server, app } = await loggedIn();
  const app2 = loadApp(server);
  Object.assign(app2.localStorage._data, app.localStorage._data);
  app2.Supabase.restoreSession();
  const statuses = [];
  app2.Sync.init("alice");
  app2.Sync.onStatusChange((s) => statuses.push(s));
  const before = server.calls.length;
  await app2.Sync.pullAll();
  assert.ok(server.calls.length > before, "pull made requests");
  assert.strictEqual(statuses[statuses.length - 1], "synced");
});

// ---- Polling cost --------------------------------------------------------
function fullTableGets(server, from) {
  return server.calls.slice(from).filter((c) =>
    c.method === "GET" && c.path.startsWith("/rest/v1/") && !c.search.includes("limit=1"));
}

test("a poll with no remote changes downloads no table data", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("t1"), tx("t2")]);
  await settle();
  await app.Sync.pullAll();
  await app.Sync.poll(); // the first poll after our own write sees it once
  const from = server.calls.length;
  await app.Sync.poll();
  await app.Sync.poll();
  assert.deepStrictEqual(fullTableGets(server, from), []);
  assert.ok(server.calls.length > from, "the change check itself ran");
  assert.strictEqual(app.Sync.getStatus(), "synced");
});

test("a poll pulls everything after a remote insert, edit or delete", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("t1")]);
  await settle();
  await app.Sync.pullAll();
  await app.Sync.poll();
  const local = () => JSON.parse(app.localStorage.getItem("smart-expense-tracker:transactions:alice")).map((t) => t.id + ":" + t.amount).sort();

  // Another device adds a row.
  server.tables.transactions.t2 = Object.assign({ user_id: "uid-0", tx_date: "2026-12-02" }, tx("t2", 50), { updated_at: server.stamp() });
  await app.Sync.poll();
  assert.deepStrictEqual(local(), ["t1:100", "t2:50"]);

  // ...edits one (same count, newer updated_at)...
  server.tables.transactions.t2 = Object.assign({}, server.tables.transactions.t2, { amount: 75, updated_at: server.stamp() });
  await app.Sync.poll();
  assert.deepStrictEqual(local(), ["t1:100", "t2:75"]);

  // ...and deletes one (count drops, updated_at may not move).
  delete server.tables.transactions.t1;
  await app.Sync.poll();
  assert.deepStrictEqual(local(), ["t2:75"]);
});

test("without a row count from the server, every poll falls back to a full pull", async () => {
  const { server, app } = await loggedIn({ noCountHeader: true });
  await app.Sync.pullAll();
  const from = server.calls.length;
  await app.Sync.poll();
  assert.strictEqual(fullTableGets(server, from).length, 4);
});

test("polling stops while the tab is hidden and catches up when it is shown", async () => {
  const { server, app } = await loggedIn();
  assert.strictEqual(app._timers.size, 1, "polling after sign-in");
  app._setVisibility("hidden");
  assert.strictEqual(app._timers.size, 0, "no polling while hidden");
  const from = server.calls.length;
  app._setVisibility("visible");
  await settle();
  assert.strictEqual(app._timers.size, 1, "polling again");
  assert.ok(server.calls.length > from, "checked for changes on return");
  app.Sync.stop();
  assert.strictEqual(app._timers.size, 0);
  app._setVisibility("visible");
  assert.strictEqual(app._timers.size, 0, "a stopped session does not restart polling");
});

test("an edit still uploading is not reverted by a poll that sees the old row", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveTransactions([tx("t1", 100)]);
  await settle();
  // Hold the next upsert in flight.
  const realFetch = app.fetch;
  let release;
  app.fetch = (url, init) => {
    if (init && init.method === "POST" && String(url).includes("transactions") && !release) {
      return new Promise((r) => { release = () => r(realFetch(url, init)); });
    }
    return realFetch(url, init);
  };
  app.Sync.saveTransactions([tx("t1", 200)]);
  await settle();
  assert.ok(release, "upsert should be in flight");
  await app.Sync.pullAll(); // the server still has amount 100
  assert.strictEqual(app.Sync.loadTransactions()[0].amount, 200);
  release();
  await settle();
  await app.Sync.pullAll();
  assert.strictEqual(app.Sync.loadTransactions()[0].amount, 200);
  assert.strictEqual(server.tables.transactions.t1.amount, 200);
});

// ---- Dates: time of day and the local calendar day ------------------------
// Node reads process.env.TZ when it changes, so each case runs in zones on
// both sides of UTC. The dates a person sees must not shift a day.
const ZONES = ["Asia/Bangkok", "Pacific/Tongatapu", "America/Los_Angeles"];
async function inZones(fn) {
  const saved = process.env.TZ;
  try {
    for (const zone of ZONES) { process.env.TZ = zone; await fn(zone); }
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
}

test("a row keeps its time of day, and tx_date is the local calendar day", async () => {
  await inZones(async (zone) => {
    const { server, app } = await loggedIn();
    // 01:30 local: on the previous day in UTC east of Greenwich.
    const when = new Date(2026, 11, 8, 1, 30).toISOString();
    app.Sync.saveTransactions([Object.assign(tx("d1"), { date: when })]);
    await settle();
    const row = server.tables.transactions.d1;
    assert.strictEqual(row.tx_date, "2026-12-08", zone);
    assert.strictEqual(row.tx_at, when, zone);
    await app.Sync.pullAll();
    assert.strictEqual(app.Sync.loadTransactions().find((t) => t.id === "d1").date, when, zone);
  });
});

test("a date-only row keeps its day both ways: saved as that day, read as local noon", async () => {
  await inZones(async (zone) => {
    const { server, app } = await loggedIn();
    app.Sync.saveTransactions([tx("d2")]); // date: "2026-12-01"
    await settle();
    assert.strictEqual(server.tables.transactions.d2.tx_date, "2026-12-01", zone);
    assert.strictEqual(server.tables.transactions.d2.tx_at, null, zone);

    server.tables.transactions.old = Object.assign(tx("old"), { user_id: app.Supabase.getUserId(), tx_date: "2026-12-01" });
    delete server.tables.transactions.old.date;
    await app.Sync.pullAll();
    const got = app.Sync.loadTransactions().find((t) => t.id === "old").date;
    assert.strictEqual(got, new Date(2026, 11, 1, 12, 0).toISOString(), zone);
  });
});

// ---- Recurring items ------------------------------------------------------
function recItem(over) {
  return Object.assign({
    id: "r1", name: "Netflix", type: "expense", category: "Entertainment",
    fixed: true, amount: 419, auto: false, frequency: "month", interval: 1,
    startDate: "2026-12-05", endDate: null, handledThrough: "2026-12-04",
    doneDates: [], updatedAt: "2026-12-09T00:00:00.000Z"
  }, over);
}

test("recurring items push, edit and delete", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveRecurring([recItem()]);
  await settle();
  let row = server.tables.recurring.r1;
  assert.ok(row, "item not uploaded");
  assert.strictEqual(row.start_date, "2026-12-05");
  assert.strictEqual(row.handled_through, "2026-12-04");
  assert.strictEqual(row.user_id, app.Supabase.getUserId());
  app.Sync.saveRecurring([recItem({ amount: 499, doneDates: ["2027-01-05"] })], ["r1"]);
  await settle();
  row = server.tables.recurring.r1;
  assert.strictEqual(Number(row.amount), 499);
  assert.deepStrictEqual(Array.from(row.done_dates), ["2027-01-05"]);
  app.Sync.deleteRecurringRemote("r1");
  await settle();
  assert.strictEqual(server.tables.recurring.r1, undefined);
  assert.deepStrictEqual(queue(app), []);
});

test("recurring items pull to another device", async () => {
  const { server, app } = await loggedIn();
  app.Sync.saveRecurring([recItem({ endDate: "2030-11-05" })]);
  await settle();
  const other = loadApp(server);
  const r = await other.ExpenseAuth.login("alice", "secret123");
  assert.ok(r.ok, r.error);
  other.Sync.init("alice");
  let changed = null;
  other.Sync.onDataChange((c) => { changed = c; });
  await other.Sync.pullAll();
  const items = other.Sync.loadRecurring();
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].name, "Netflix");
  assert.strictEqual(items[0].endDate, "2030-11-05");
  assert.strictEqual(items[0].amount, 419);
  assert.strictEqual(items[0].fixed, true);
  assert.ok(changed && changed.recurring, "change not reported");
});

test("an offline-created recurring item survives a pull before it uploads", async () => {
  const { server, app } = await loggedIn();
  server.failNext = 1;
  app.Sync.saveRecurring([recItem()]);
  await settle();
  assert.ok(queue(app).some((q) => q.type === "upsertRec"), "failed push not queued");
  await app.Sync.pullAll();
  assert.strictEqual(app.Sync.loadRecurring().length, 1);
});

test("without the recurring table, sync keeps working and stays out of error", async () => {
  const { server, app } = await loggedIn({ noRecurringTable: true });
  app.Sync.saveRecurring([recItem()]);
  app.Sync.saveTransactions([tx("t1")]);
  await settle();
  await app.Sync.pullAll();
  assert.ok(server.tables.transactions.t1, "transaction not uploaded");
  assert.notStrictEqual(app.Sync.getStatus(), "error", app.Sync.getLastError());
  assert.strictEqual(app.Sync.loadRecurring().length, 1, "local item lost");
  const before = server.calls.length;
  await app.Sync.poll();
  const pulled = server.calls.slice(before).filter((c) => c.method === "GET" && !c.search.includes("limit=1"));
  assert.deepStrictEqual(pulled.map((c) => c.path), [], "poll downloaded tables with nothing changed");
});

test("two devices recording the same occurrence leave one transaction", async () => {
  const { server, app } = await loggedIn();
  const other = loadApp(server);
  await other.ExpenseAuth.login("alice", "secret123");
  other.Sync.init("alice");
  const rec = { id: "rec-r1-2026-12-05", type: "expense", amount: 419, category: "Entertainment", description: "Netflix", date: "2026-12-05T05:00:00.000Z" };
  app.Sync.saveTransactions([rec]);
  other.Sync.saveTransactions([Object.assign({}, rec)]);
  await settle();
  assert.strictEqual(Object.keys(server.tables.transactions).length, 1);
});
