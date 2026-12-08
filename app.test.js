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

test("the header has a mode picker with Auto, Light and Dark", () => {
  const html = read("index.html");
  assert.match(html, /id="modeToggle"[^>]*aria-expanded="false"/);
  const modes = [...html.matchAll(/data-mode="(\w+)" aria-pressed=/g)].map((m) => m[1]);
  assert.deepStrictEqual(modes, ["auto", "light", "dark"]);
  assert.match(read("app.js"), /Theme\.setMode\(/);
});

test("theme.js runs before the Tailwind CDN so a slow CDN cannot flash light", () => {
  const html = read("index.html");
  const theme = html.indexOf('<script src="theme.js">');
  assert.ok(theme !== -1 && theme < html.indexOf("cdn.tailwindcss.com"));
});

test("the mode picker is a disclosure of pressed buttons, not an ARIA menu", () => {
  // role="menu" promises arrow-key navigation, which screen-reader users then
  // cannot find; plain buttons in a disclosure work with Tab and Enter.
  const html = read("index.html");
  const block = html.slice(html.indexOf('id="modeToggle"'), html.indexOf('id="langToggle"'));
  assert.doesNotMatch(block, /role="menu|menuitemradio|aria-haspopup/);
  assert.strictEqual((block.match(/data-mode="\w+" aria-pressed="(true|false)"/g) || []).length, 3);
  const app = read("app.js");
  assert.match(app, /"aria-pressed"/);
  assert.match(app, /modeMenu"\)\.addEventListener\("focusout"/);
});

// ---- Edit dialog follow-ups -------------------------------------------------
test("custom category names are escaped before they go into the selects", () => {
  const app = read("app.js");
  const fn = app.slice(app.indexOf("function populateCategorySelect"), app.indexOf("function bindEvents"));
  assert.ok(fn.includes("escapeHtml(c)"), "category names are not escaped");
  // Every <option> built from a category, anywhere in app.js (the
  // transactions filter too).
  const raw = app.split(/\r?\n/).filter((l) => /<option value="' \+ (?!escapeHtml)/.test(l));
  assert.deepStrictEqual(raw, []);
});

test("an invalid amount is explained in text, not only by a red border", () => {
  const html = read("index.html");
  assert.match(html, /id="eAmount"[^>]*aria-describedby="eAmountError"/);
  assert.match(html, /id="eAmountError"[^>]*role="alert"[^>]*data-i18n="amountInvalid"/);
  const I18n = require("./i18n.js");
  for (const key of ["amountInvalid", "txDeletedElsewhere"]) {
    I18n.setLang("en"); const en = I18n.t(key);
    I18n.setLang("th"); const th = I18n.t(key);
    assert.ok(en !== key && th !== key && th !== en, key);
  }
});

test("saving a row deleted on another device says so instead of closing silently", () => {
  const app = read("app.js");
  assert.ok(app.includes('t("txDeletedElsewhere")'), "no deleted-elsewhere message");
  assert.ok(app.includes("TxEdit.mergeEdit("), "edits are not merged field by field");
});

test("the edit dialog stands out from the page in dark mode", () => {
  const html = read("index.html");
  assert.match(html, /<dialog id="txDialog"[\s\S]*?class="[^"]*ring-1 ring-line/);
  assert.ok(html.includes("html.dark .tx-dialog::backdrop"), "no dark backdrop");
});

test("category names and colours are never put into markup raw", () => {
  const app = read("app.js");
  // A name alone on a line of a markup string (the spending chart did this).
  const bare = app.split(/\r?\n/).map((l, i) => [i + 1, l])
    .filter(([, l]) => /^\s+(cat|name|c|t\.category) \+\s*$/.test(l));
  assert.deepStrictEqual(bare, []);
  // A custom colour ends up inside style="background:..."; only #hex is allowed.
  const uses = app.match(/entry\.color/g) || [];
  const safe = app.match(/safeColor\(entry\.color\)/g) || [];
  assert.ok(uses.length > 0 && uses.length === safe.length, "entry.color used without safeColor");
});
