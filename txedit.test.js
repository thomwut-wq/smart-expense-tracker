// Bangkok is UTC+7, so a row stored late in the UTC evening belongs to the
// next local day. Set before anything creates a Date.
process.env.TZ = "Asia/Bangkok";

const test = require("node:test");
const assert = require("node:assert");
const TxEdit = require("./txedit.js");

const ORIGINAL = Object.freeze({
  id: "a1",
  type: "expense",
  amount: 150,
  category: "Food",
  description: "Lunch",
  date: "2026-06-25T20:00:00.000Z"
});

function fieldsFrom(tx, overrides) {
  return Object.assign({
    type: tx.type,
    amount: String(tx.amount),
    date: TxEdit.toDateInputValue(tx.date),
    category: tx.category,
    description: tx.description
  }, overrides);
}

test("toDateInputValue gives the local calendar date", () => {
  assert.strictEqual(TxEdit.toDateInputValue("2026-06-25T20:00:00.000Z"), "2026-06-26");
});

test("toDateInputValue returns an empty string for an invalid date", () => {
  assert.strictEqual(TxEdit.toDateInputValue("nope"), "");
});

test("saving without changes returns the transaction unchanged", () => {
  assert.deepStrictEqual(TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL)), ORIGINAL);
});

test("a new amount is stored as a number and keeps id and date", () => {
  const out = TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL, { amount: "1250.5" }));
  assert.strictEqual(out.amount, 1250.5);
  assert.strictEqual(out.id, "a1");
  assert.strictEqual(out.date, ORIGINAL.date);
});

test("a new date is stored at local noon, like the Add form", () => {
  const out = TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL, { date: "2026-07-01" }));
  assert.strictEqual(out.date, new Date("2026-07-01T12:00:00").toISOString());
});

test("an empty date keeps the stored date", () => {
  const out = TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL, { date: "" }));
  assert.strictEqual(out.date, ORIGINAL.date);
});

for (const bad of ["", "0", "-5", "abc"]) {
  test(`amount ${JSON.stringify(bad)} is rejected`, () => {
    assert.strictEqual(TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL, { amount: bad })), null);
  });
}

test("the description is trimmed", () => {
  const out = TxEdit.applyEdit(ORIGINAL, fieldsFrom(ORIGINAL, { description: "  Rent  " }));
  assert.strictEqual(out.description, "Rent");
});

test("type and category changes are applied, extra keys are kept", () => {
  const tx = Object.freeze(Object.assign({ extra: 7 }, ORIGINAL));
  const out = TxEdit.applyEdit(tx, fieldsFrom(tx, { type: "income", category: "Income" }));
  assert.strictEqual(out.type, "income");
  assert.strictEqual(out.category, "Income");
  assert.strictEqual(out.extra, 7);
});
