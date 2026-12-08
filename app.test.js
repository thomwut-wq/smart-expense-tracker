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

// ---- Edit transaction wiring ----------------------------------------------
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");

test("index.html loads txedit.js before app.js", () => {
  const html = read("index.html");
  const edit = html.indexOf('<script src="txedit.js">');
  assert.ok(edit !== -1, "txedit.js is not loaded");
  assert.ok(edit < html.indexOf('<script src="app.js">'));
});

test("the service worker caches txedit.js for offline use", () => {
  assert.match(read("sw.js"), /"\.\/txedit\.js"/);
});

test("edit dialog strings exist in English and Thai", () => {
  const I18n = require("./i18n.js");
  for (const lang of ["en", "th"]) {
    I18n.setLang(lang);
    for (const key of ["editTransaction", "deleteTransaction", "confirmDeleteTx", "editRowHint"]) {
      assert.notStrictEqual(I18n.t(key), key, `${lang}.${key} is missing`);
    }
  }
  // t() falls back to English, so also check Thai really differs.
  I18n.setLang("th");
  const th = I18n.t("editTransaction");
  I18n.setLang("en");
  assert.notStrictEqual(th, I18n.t("editTransaction"), "th.editTransaction falls back to English");
});

test("table rows no longer carry their own Delete button", () => {
  const src = read("app.js");
  const body = src.slice(src.indexOf("function renderTable"), src.indexOf("function populateFilterCategories"));
  assert.ok(!body.includes("delete-btn"));
});

// role="button" on a <tr> hides the row's cells from screen readers; each row
// gets a real <button> instead, and the row keeps its table semantics.
test("rows keep table semantics and open the editor from a real button", () => {
  const src = read("app.js");
  const body = src.slice(src.indexOf("function renderTable"), src.indexOf("function populateFilterCategories"));
  assert.ok(!body.includes('role="button"'), "renderTable still puts role=button on rows");
  assert.match(body, /<button type="button" data-edit-id=/);
});

// ---- Appearance (Auto / Light / Dark) ---------------------------------------
test("the appearance strings exist in English and Thai", () => {
  const I18n = require("./i18n.js");
  for (const key of ["appearance", "modeAuto", "modeLight", "modeDark"]) {
    I18n.setLang("en");
    const en = I18n.t(key);
    I18n.setLang("th");
    const th = I18n.t(key);
    assert.ok(en && en !== key, "missing en " + key);
    assert.ok(th && th !== key && th !== en, "missing th " + key);
  }
});

test("the header has a mode menu with Auto, Light and Dark", () => {
  const html = read("index.html");
  assert.match(html, /id="modeToggle"[^>]*aria-haspopup="menu"/);
  const modes = [...html.matchAll(/role="menuitemradio"[^>]*data-mode="(\w+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(modes, ["auto", "light", "dark"]);
  assert.match(read("app.js"), /Theme\.setMode\(/);
});
