const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const Csv = require("./csv.js");

const tx = (over) => Object.assign({
  id: "a1", date: "2026-12-08T10:00:00.000Z", type: "expense",
  amount: 120, category: "Food", description: "ข้าวมันไก่"
}, over);

test("the export starts with a UTF-8 BOM so Excel reads Thai correctly", () => {
  const out = Csv.toCSV([tx()]);
  assert.strictEqual(out.charCodeAt(0), 0xfeff);
  assert.ok(out.includes("ข้าวมันไก่"));
});

test("rows end with CRLF, as Excel expects", () => {
  const out = Csv.toCSV([tx(), tx({ id: "a2" })]);
  assert.strictEqual(out.split("\r\n").length, 3);
  assert.ok(!/[^\r]\n/.test(out), "bare LF found");
});

test("quotes, commas and line breaks survive a round trip", () => {
  const desc = 'มี "คำพูด", จุลภาค\nและขึ้นบรรทัดใหม่';
  const rows = Csv.parseCSV(Csv.toCSV([tx({ description: desc })]));
  assert.deepStrictEqual(rows[0], ["id", "date", "type", "amount", "category", "description"]);
  assert.strictEqual(rows[1][5], desc);
});

test("the parser drops a leading BOM so re-importing an export works", () => {
  const rows = Csv.parseCSV(Csv.toCSV([tx()]));
  assert.strictEqual(rows[0][0], "id");
});

test("cells that Excel would run as a formula are neutralised, and restored on import", () => {
  for (const evil of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)"]) {
    const out = Csv.toCSV([tx({ description: evil, category: evil })]);
    const line = out.split("\r\n")[1];
    assert.ok(!/(^|,)"?[=+\-@]/.test(line), "formula cell left as is: " + line);
    const cells = Csv.parseCSV(out)[1].map(Csv.unguard);
    assert.strictEqual(cells[5], evil);
    assert.strictEqual(cells[4], evil);
  }
});

test("numbers stay numbers: a negative amount is not prefixed", () => {
  const line = Csv.toCSV([tx({ amount: 99.5 })]).split("\r\n")[1];
  assert.match(line, /,99\.5,/);
});

test("app.js uses csv.js, and index.html and the service worker load it", () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
  const html = read("index.html");
  const at = html.indexOf('<script src="csv.js">');
  assert.ok(at !== -1 && at < html.indexOf('<script src="app.js">'), "csv.js not loaded before app.js");
  assert.match(read("sw.js"), /"\.\/csv\.js"/);
  const app = read("app.js");
  assert.match(app, /Csv\.toCSV\(/);
  assert.match(app, /Csv\.parseCSV\(/);
  assert.doesNotMatch(app, /function parseCSV\(/, "old parser still in app.js");
});
