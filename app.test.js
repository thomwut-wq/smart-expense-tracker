const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

// app.js needs a full DOM, so it has no behaviour tests. This catches the
// cheapest bug it had: renderActiveTab() called renderCategoryChart(), which
// never existed. The ReferenceError stopped showAppScreen() on every page
// load with a saved session, skipping the first pull and the idle timer.
test("every render/load/show/update/refresh/apply helper app.js calls is defined", () => {
  const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const defined = new Set([...src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]));
  const called = new Set(
    [...src.matchAll(/(?<![.\w$])((?:render|load|show|update|refresh|apply)[A-Za-z]*)\s*\(/g)].map((m) => m[1])
  );
  const missing = [...called].filter((name) => !defined.has(name));
  assert.deepStrictEqual(missing, []);
});
