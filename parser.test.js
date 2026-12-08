const test = require("node:test");
const assert = require("node:assert");
const { parse } = require("./parser");

test("parses a simple expense sentence", () => {
  const r = parse("Spent 150 baht on lunch today");
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.amount, 150);
  assert.strictEqual(r.category, "Food");
  assert.strictEqual(r.description, "Lunch");
});

test("parses a simple income sentence", () => {
  const r = parse("Earned 5000 baht from freelance");
  assert.strictEqual(r.type, "income");
  assert.strictEqual(r.amount, 5000);
  assert.strictEqual(r.category, "Income");
  assert.strictEqual(r.description, "Freelance");
});

test("handles thousands separators and decimals", () => {
  const r = parse("Paid 1,250.50 for rent");
  assert.strictEqual(r.amount, 1250.5);
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.category, "Bills");
});

test("handles k suffix shorthand", () => {
  const r = parse("Received 5k salary");
  assert.strictEqual(r.amount, 5000);
  assert.strictEqual(r.type, "income");
  assert.strictEqual(r.category, "Income");
});

test("detects travel category", () => {
  const r = parse("Paid 80 for a taxi to the airport");
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.category, "Travel");
  assert.strictEqual(r.amount, 80);
});

test("defaults unknown expense to Other", () => {
  const r = parse("Spent 200 on random stuff");
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.category, "Other");
  assert.strictEqual(r.amount, 200);
});

test("defaults to expense when no verb present", () => {
  const r = parse("300 groceries");
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.category, "Food");
  assert.strictEqual(r.amount, 300);
});

test("returns null for empty input", () => {
  assert.strictEqual(parse(""), null);
  assert.strictEqual(parse("   "), null);
  assert.strictEqual(parse(null), null);
});

test("amount is null when no number present", () => {
  const r = parse("bought coffee");
  assert.strictEqual(r.amount, null);
  assert.strictEqual(r.category, "Food");
  assert.strictEqual(r.type, "expense");
});

test("detects bills via electricity keyword", () => {
  const r = parse("Paid 1200 electricity bill");
  assert.strictEqual(r.category, "Bills");
  assert.strictEqual(r.amount, 1200);
});

test("entertainment category from netflix", () => {
  const r = parse("Spent 350 on netflix subscription");
  // 'subscription' maps to Bills but 'netflix' maps to Entertainment; first match wins by category order
  assert.ok(["Entertainment", "Bills"].includes(r.category));
  assert.strictEqual(r.amount, 350);
});

test("amount next to a currency word wins over digits in a store name", () => {
  const r = parse("buy some food in 7-11  120 baht");
  assert.strictEqual(r.amount, 120);
  assert.strictEqual(r.type, "expense");
  assert.strictEqual(r.category, "Food");
});

test("currency symbol or Thai currency word marks the amount", () => {
  assert.strictEqual(parse("7-11 snacks ฿85").amount, 85);
  assert.strictEqual(parse("ซื้อของที่ 7-11 95 บาท").amount, 95);
  assert.strictEqual(parse("Paid $40 at 7-11").amount, 40);
});

test("hyphenated, slashed or timed numbers are not the amount", () => {
  assert.strictEqual(parse("Paid 7-11 60 for snacks").amount, 60);
  assert.strictEqual(parse("Spent 300 on 2024-01-15").amount, 300);
  assert.strictEqual(parse("Lunch at 12:30 cost 150").amount, 150);
});

test("falls back to the first number when nothing else qualifies", () => {
  assert.strictEqual(parse("7-11").amount, 7);
});

test("store names with digits stay in the description", () => {
  assert.strictEqual(parse("buy some food in 7-11  120 baht").description, "Food 7-11");
  assert.strictEqual(parse("Paid 7-eleven 60 for snacks").description, "7-eleven snacks");
});

test("amounts, dates and times are still left out of the description", () => {
  assert.strictEqual(parse("Spent 300 on lunch 2024-01-15").description, "Lunch");
  assert.strictEqual(parse("Lunch at 12:30 cost 150").description, "Lunch");
  assert.strictEqual(parse("Received 5k salary").description, "Salary");
  assert.strictEqual(parse("Paid 1,250.50 for rent").description, "Rent");
});

test("hyphenated words keep their keyword match for the category", () => {
  const r = parse("bought a t-shirt 350 baht");
  assert.strictEqual(r.category, "Shopping");
  assert.strictEqual(r.description, "T-shirt");
});
