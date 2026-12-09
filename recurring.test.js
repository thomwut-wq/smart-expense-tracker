const test = require("node:test");
const assert = require("node:assert");
const R = require("./recurring.js");

function item(over) {
  return Object.assign({
    id: "r1", name: "Netflix", type: "expense", category: "Entertainment",
    fixed: true, amount: 419, auto: false,
    frequency: "month", interval: 1, startDate: "2026-12-05", endDate: null,
    handledThrough: "2026-12-04", doneDates: [], updatedAt: "2026-12-01T00:00:00.000Z"
  }, over);
}

// ---- occurrences ----------------------------------------------------------
test("monthly on the 31st clamps and does not drift", () => {
  const it = item({ startDate: "2027-01-31" });
  assert.deepStrictEqual(R.occurrences(it, null, "2027-05-31"),
    ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
});

test("leap day yearly falls on 28 Feb in other years and back on 29 Feb", () => {
  const it = item({ frequency: "year", startDate: "2028-02-29" });
  assert.deepStrictEqual(R.occurrences(it, null, "2032-03-01"),
    ["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
});

test("every 2 weeks", () => {
  const it = item({ frequency: "week", interval: 2, startDate: "2026-12-04" });
  assert.deepStrictEqual(R.occurrences(it, null, "2027-01-01"), ["2026-12-04", "2026-12-18", "2027-01-01"]);
});

test("every 3 months, and `after` is exclusive", () => {
  const it = item({ interval: 3, startDate: "2026-01-15" });
  assert.deepStrictEqual(R.occurrences(it, "2026-01-15", "2026-12-31"), ["2026-04-15", "2026-07-15", "2026-10-15"]);
});

test("end date is inclusive and stops the schedule", () => {
  const it = item({ startDate: "2026-01-05", endDate: "2026-03-05" });
  assert.deepStrictEqual(R.occurrences(it, null, "2026-12-31"), ["2026-01-05", "2026-02-05", "2026-03-05"]);
});

// ---- pending / markDone ---------------------------------------------------
test("pending skips handled, done and already-recorded dates", () => {
  const it = item({ startDate: "2026-09-05", handledThrough: "2026-09-05", doneDates: ["2026-11-05"] });
  const ids = { "rec-r1-2026-12-05": true };
  assert.deepStrictEqual(R.pending(it, "2026-12-09", ids), ["2026-10-05"]);
  assert.deepStrictEqual(R.pending(it, "2026-12-09", {}), ["2026-10-05", "2026-12-05"]);
});

test("nothing is pending before its day", () => {
  assert.deepStrictEqual(R.pending(item(), "2026-12-04", {}), []);
});

test("markDone out of order then in order compacts doneDates", () => {
  let it = item({ startDate: "2026-09-05", handledThrough: "2026-09-04" });
  it = R.markDone(it, "2026-11-05");
  assert.strictEqual(it.handledThrough, "2026-09-04");
  assert.deepStrictEqual(it.doneDates, ["2026-11-05"]);
  it = R.markDone(it, "2026-09-05");
  assert.strictEqual(it.handledThrough, "2026-09-05");
  it = R.markDone(it, "2026-10-05");
  assert.strictEqual(it.handledThrough, "2026-11-05");
  assert.deepStrictEqual(it.doneDates, []);
});

test("markDone returns a new object", () => {
  const it = item();
  const done = R.markDone(it, "2026-12-05");
  assert.notStrictEqual(done, it);
  assert.strictEqual(it.handledThrough, "2026-12-04");
});

test("a deleted recorded transaction does not come back", () => {
  const it = R.markDone(item(), "2026-12-05");
  assert.deepStrictEqual(R.pending(it, "2026-12-09", {}), []);
});

// ---- runDue ---------------------------------------------------------------
test("runDue adds automatic items once and is idempotent", () => {
  const items = [item({ auto: true, startDate: "2026-10-05", handledThrough: "2026-10-04" })];
  const first = R.runDue(items, [], "2026-12-09");
  assert.deepStrictEqual(first.added.map((t) => t.id), ["rec-r1-2026-10-05", "rec-r1-2026-11-05", "rec-r1-2026-12-05"]);
  assert.strictEqual(first.added[0].amount, 419);
  assert.strictEqual(first.added[0].description, "Netflix");
  assert.deepStrictEqual(first.cards, []);
  const second = R.runDue(first.items, first.added, "2026-12-09");
  assert.deepStrictEqual(second.added, []);
  assert.strictEqual(second.items[0], first.items[0], "unchanged item keeps its identity");
});

test("runDue makes cards for non-automatic items, oldest first, with last amount for varying items", () => {
  const power = item({ id: "p", name: "Power", fixed: false, amount: null, startDate: "2026-11-20", handledThrough: "2026-11-19" });
  const netflix = item({ startDate: "2026-11-05", handledThrough: "2026-11-04" });
  const txs = [
    { id: "rec-p-2026-10-20", amount: 1100, date: "2026-10-20T05:00:00.000Z" },
    { id: "rec-p-2026-09-20", amount: 900, date: "2026-09-20T05:00:00.000Z" }
  ];
  const out = R.runDue([power, netflix], txs, "2026-12-09");
  assert.deepStrictEqual(out.added, []);
  assert.deepStrictEqual(out.cards.map((c) => [c.itemId, c.date, c.amount, c.fixed]), [
    ["r1", "2026-11-05", 419, true],
    ["p", "2026-11-20", 1100, false],
    ["r1", "2026-12-05", 419, true]
  ]);
});

test("lastAmount falls back to the item's amount, then null", () => {
  assert.strictEqual(R.lastAmount(item({ fixed: false, amount: 500 }), []), 500);
  assert.strictEqual(R.lastAmount(item({ fixed: false, amount: null }), []), null);
});

// ---- normalize / reschedule ----------------------------------------------
const form = (over) => Object.assign({
  name: " Netflix ", type: "expense", category: "Entertainment", fixed: true, amount: "419",
  auto: false, frequency: "month", interval: "1", startDate: "2026-12-05", endDate: ""
}, over);

test("normalize fills a new item", () => {
  const it = R.normalize(form(), "2026-12-09");
  assert.strictEqual(it.name, "Netflix");
  assert.strictEqual(it.amount, 419);
  assert.strictEqual(it.interval, 1);
  assert.strictEqual(it.endDate, null);
  assert.strictEqual(it.handledThrough, "2026-12-04");
  assert.deepStrictEqual(it.doneDates, []);
  assert.match(it.id, /^r_/);
});

test("normalize rejects bad input", () => {
  assert.strictEqual(R.normalize(form({ name: "  " })), null);
  assert.strictEqual(R.normalize(form({ amount: "" })), null, "fixed needs an amount");
  assert.strictEqual(R.normalize(form({ amount: "-5" })), null);
  assert.strictEqual(R.normalize(form({ endDate: "2026-12-01" })), null, "end before start");
  assert.strictEqual(R.normalize(form({ interval: "0" })), null);
  assert.strictEqual(R.normalize(form({ interval: "13" })), null, "13 months");
  assert.ok(R.normalize(form({ frequency: "week", interval: "52" })));
  assert.strictEqual(R.normalize(form({ frequency: "day" })), null);
  assert.strictEqual(R.normalize(form({ startDate: "2026-02-30" })), null);
});

test("normalize forces auto off when the amount is not fixed", () => {
  const it = R.normalize(form({ fixed: false, amount: "", auto: true }));
  assert.strictEqual(it.auto, false);
  assert.strictEqual(it.amount, null);
});

test("normalize keeps the id and handled state of an existing item", () => {
  const it = R.normalize(Object.assign(form(), { id: "r1", handledThrough: "2026-12-05", doneDates: [] }));
  assert.strictEqual(it.id, "r1");
  assert.strictEqual(it.handledThrough, "2026-12-05");
});

test("reschedule moves handledThrough to today only when the schedule changes", () => {
  const old = item({ handledThrough: "2026-10-04", doneDates: ["2026-11-05"] });
  const renamed = R.reschedule(old, item({ name: "Netflix 4K", amount: 499 }), "2026-12-09");
  assert.strictEqual(renamed.handledThrough, "2026-10-04");
  assert.deepStrictEqual(renamed.doneDates, ["2026-11-05"]);
  const moved = R.reschedule(old, item({ startDate: "2026-12-10" }), "2026-12-09");
  assert.strictEqual(moved.handledThrough, "2026-12-09");
  assert.deepStrictEqual(moved.doneDates, []);
});

test("nextDue is the earliest open occurrence, null after the end", () => {
  assert.strictEqual(R.nextDue(item(), "2026-12-09"), "2026-12-05");
  assert.strictEqual(R.nextDue(R.markDone(item(), "2026-12-05"), "2026-12-09"), "2027-01-05");
  assert.strictEqual(R.nextDue(item({ endDate: "2026-12-05", handledThrough: "2026-12-05" }), "2026-12-09"), null);
});

// ---- dates in local time --------------------------------------------------
test("toTransaction uses local noon on the day, in any time zone", () => {
  const saved = process.env.TZ;
  try {
    for (const tz of ["Asia/Bangkok", "Pacific/Tongatapu", "America/Los_Angeles"]) {
      process.env.TZ = tz;
      const tx = R.toTransaction(item(), "2026-12-05", 419);
      const d = new Date(tx.date);
      assert.strictEqual(d.getDate(), 5, tz);
      assert.strictEqual(d.getHours(), 12, tz);
      assert.strictEqual(tx.id, "rec-r1-2026-12-05");
      assert.strictEqual(R.todayLocal(new Date(2026, 11, 9, 0, 30)), "2026-12-09", tz);
    }
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});

test("an occurrence recorded on another device is marked done, so deleting it later does not bring it back", () => {
  const items = [item()];
  const synced = [{ id: "rec-r1-2026-12-05", amount: 419, date: "2026-12-05T05:00:00.000Z" }];
  const out = R.runDue(items, synced, "2026-12-09");
  assert.deepStrictEqual(out.cards, []);
  assert.strictEqual(out.items[0].handledThrough, "2026-12-05");
  assert.deepStrictEqual(R.runDue(out.items, [], "2026-12-09").cards, []);
});
