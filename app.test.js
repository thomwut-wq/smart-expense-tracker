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

// ---- Accessibility audit (WCAG 2.2 AA) -------------------------------------
test("every filter, import and colour field has a translated accessible name", () => {
  const html = read("index.html");
  const I18n = require("./i18n.js");
  for (const id of ["filterSearch", "filterType", "filterCategory", "filterFrom", "filterTo", "importMode", "catColor"]) {
    const m = html.match(new RegExp('id="' + id + '"[^>]*data-i18n-aria-label="([a-zA-Z]+)"'));
    assert.ok(m, id + " has no data-i18n-aria-label");
    I18n.setLang("en"); const en = I18n.t(m[1]);
    I18n.setLang("th"); const th = I18n.t(m[1]);
    assert.ok(en !== m[1] && th !== m[1] && en !== th, id + ": " + m[1]);
  }
  assert.ok(read("i18n.js").includes('setAttribute("aria-label"'), "i18n does not apply data-i18n-aria-label");
});

test("status messages are announced to screen readers", () => {
  const html = read("index.html");
  assert.match(html, /id="smartHint"[^>]*role="status"/);
  assert.match(html, /id="authMessage"[^>]*role="alert"/);
  // The banner counts down every second; announce it once, from a separate region.
  assert.match(html, /id="sessionWarningAnnounce"[^>]*role="alert"[^>]*class="sr-only"/);
  const app = read("app.js");
  const show = app.slice(app.indexOf("function showSessionWarning"), app.indexOf("function updateCountdown"));
  assert.ok(show.includes('el("sessionWarningAnnounce").textContent'), "warning not announced");
});

test("the selected tab is exposed, not shown by colour alone", () => {
  const app = read("app.js");
  assert.ok(/\.app-tab[\s\S]{0,600}setAttribute\("aria-current"/.test(app), "app tabs lack aria-current");
  const html = read("index.html");
  assert.match(html, /id="tabSignin"[^>]*aria-pressed="true"/);
  assert.match(html, /id="tabRegister"[^>]*aria-pressed="false"/);
  const sw = app.slice(app.indexOf("function switchAuthTab"), app.indexOf("clearAuthMessage();", app.indexOf("function switchAuthTab")));
  assert.ok(sw.includes('setAttribute("aria-pressed"'), "auth tabs do not update aria-pressed");
  assert.ok(!/text-muted/.test(sw) && !/id="tabRegister"[^>]*text-muted/.test(html), "inactive auth tab uses text-muted");
});

test("focused fields get a border that stands out (3:1)", () => {
  for (const f of ["index.html", "app.js"]) assert.ok(!read(f).includes("focus:border-accent-400"), f);
});

test("the spending trend chart has a text alternative", () => {
  const app = read("app.js");
  const start = app.indexOf("function renderTrendChart");
  // Up to the next top-level function (inner helpers are indented further).
  const fn = app.slice(start, app.indexOf("\n  function ", start + 30));
  assert.ok(/<svg [^\n]*role="img" aria-label="' \+ escapeHtml\(chartLabel\)/.test(fn), "chart svg has no role/label");
  assert.ok(fn.includes('t("trendChartLabel"'), "chart label is not translated");
});

test("the sign-in screen is the page's main landmark", () => {
  assert.match(read("index.html"), /<main id="authScreen"/);
});

test("adding or editing a row keeps the list newest-first", () => {
  const app = read("app.js");
  for (const name of ["function addTransaction", "function updateTransaction"]) {
    const start = app.indexOf(name);
    const fn = app.slice(start, app.indexOf("\n  function ", start + 20));
    assert.ok(fn.includes("TxEdit.sortByDateDesc(state.transactions)"), name + " does not re-sort");
  }
});

test("the idle warning moves into an open edit dialog, where it can be seen and clicked", () => {
  const app = read("app.js");
  const show = app.slice(app.indexOf("function showSessionWarning"), app.indexOf("function updateCountdown"));
  assert.ok(show.includes("placeSessionWarning()"), "warning is not placed above the dialog");
  assert.match(app, /function placeSessionWarning\(\)[\s\S]{0,600}txDialog[\s\S]{0,300}appendChild\(warn\)/);
  assert.match(app, /el\("txDialog"\)\.addEventListener\("close", placeSessionWarning\)/);
});

test("the idle auto-logout ends the cloud session and stops sync, like Sign out", () => {
  const app = read("app.js");
  const body = (name) => { const s = app.indexOf("function " + name); return app.slice(s, app.indexOf("\n  }", s)); };
  for (const name of ["handleSignout", "doIdleLogout"]) {
    assert.ok(body(name).includes("endSession()"), name + " does not call endSession()");
  }
  const end = body("endSession");
  assert.ok(end.includes("Sync.stop()") && end.includes("Supabase.signOut()") && end.includes("Auth.logout()"), "endSession is incomplete");
});

// ---- Recurring items ------------------------------------------------------
function stringsExist(keys) {
  const I18n = require("./i18n.js");
  const en = {};
  for (const lang of ["en", "th"]) {
    I18n.setLang(lang);
    for (const key of keys) {
      const v = I18n.t(key);
      assert.notStrictEqual(v, key, `${lang}.${key} is missing`);
      if (lang === "en") en[key] = v;
      else assert.notStrictEqual(v, en[key], `th.${key} falls back to English`);
    }
  }
  I18n.setLang("en");
}

test("index.html loads recurring.js before app.js, and the service worker caches it", () => {
  const html = read("index.html");
  const at = html.indexOf('<script src="recurring.js">');
  assert.ok(at !== -1 && at < html.indexOf('<script src="app.js">'), "recurring.js not loaded before app.js");
  assert.match(read("sw.js"), /"\.\/recurring\.js"/);
});

test("the dashboard has a due section, and recording or skipping is announced", () => {
  const html = read("index.html");
  const section = html.indexOf('id="dueSection"');
  assert.ok(section !== -1, "no dueSection");
  assert.ok(section < html.indexOf('id="totalIncome"'), "due section should come first on the dashboard");
  assert.match(html, /id="dueList"/);
  // Announce through a status line: aria-live on the list would read every
  // row again whenever it is re-rendered.
  assert.match(html, /id="dueStatus"[^>]*role="status"|role="status"[^>]*id="dueStatus"/);
});

test("due card strings exist in English and Thai", () => {
  stringsExist(["dueTitle", "record", "skip", "dueAmountLabel", "recordedToast", "skippedToast", "varies"]);
});

test("the due check runs at start, after remote changes and when the page is shown again", () => {
  const src = read("app.js");
  const calls = (fnName) => {
    const start = src.indexOf("function " + fnName + "(");
    assert.ok(start !== -1, fnName + " missing");
    const body = src.slice(start, src.indexOf("\n  }\n", start));
    return /runRecurring\(\)/.test(body);
  };
  assert.ok(calls("showAppScreen"), "showAppScreen does not run the due check");
  assert.ok(calls("applyRemoteChanges"), "applyRemoteChanges does not run the due check");
  assert.match(src, /visibilitychange[\s\S]{0,200}runRecurring\(\)/, "no due check when the page is shown again");
});

test("due rows put the user's item name through escapeHtml", () => {
  const src = read("app.js");
  const start = src.indexOf("function renderDueCard(");
  assert.ok(start !== -1, "renderDueCard missing");
  const body = src.slice(start, src.indexOf("\n  }\n", start));
  assert.match(body, /escapeHtml\(card\.name\)/);
});

test("settings has a recurring section with an add button, above categories", () => {
  const html = read("index.html");
  const section = html.indexOf('id="recurringSection"');
  assert.ok(section !== -1, "no recurringSection");
  assert.ok(section > html.indexOf('id="tab-panel-settings"'), "not in the settings tab");
  assert.ok(section < html.indexOf('id="categoryForm"'), "should come before categories");
  assert.match(html, /id="addRecurringBtn"/);
  assert.match(html, /id="recurringList"/);
});

test("the recurring dialog has a labelled field for every setting", () => {
  const html = read("index.html");
  const start = html.indexOf('<dialog id="recurringDialog"');
  assert.ok(start !== -1, "no recurringDialog");
  const dialog = html.slice(start, html.indexOf("</dialog>", start));
  assert.match(dialog, /aria-labelledby="recurringDialogTitle"/);
  for (const id of ["recName", "recTypeExpense", "recTypeIncome", "recCategory", "recInterval", "recFrequency",
    "recStart", "recEnd", "recFixed", "recAmount", "recAuto"]) {
    const tag = new RegExp('<input[^>]*id="' + id + '"|<select[^>]*id="' + id + '"');
    assert.match(dialog, tag, id + " missing");
    // Wrapped in a <label>, or named by a <label for>.
    const wrapped = new RegExp('<label[^>]*>(?:(?!</label>)[\\s\\S])*id="' + id + '"');
    const forLabel = new RegExp('<label[^>]*for="' + id + '"');
    assert.ok(wrapped.test(dialog) || forLabel.test(dialog), id + " has no label");
  }
  assert.match(dialog, /id="recAuto"[^>]*aria-describedby="recAutoHint"/);
  assert.match(dialog, /id="recAutoHint"/);
  assert.match(dialog, /id="recBackfill"[^>]*role="status"|role="status"[^>]*id="recBackfill"/);
});

test("recurring settings strings exist in English and Thai", () => {
  stringsExist(["recurring", "recurringDesc", "addRecurring", "editRecurring", "recName", "recEvery",
    "weeks", "months", "years", "recStart", "recEnd", "recFixed", "recAuto", "recAutoHint", "recBackfill",
    "recNext", "recDelete", "recNone", "recInvalid", "recEnded", "confirmDeleteRec"]);
});

test("schedules are described in words in both languages", () => {
  const src = read("app.js");
  assert.match(src, /function describeSchedule\(item\)/);
  stringsExist(["schedWeek", "schedWeekN", "schedMonth", "schedMonthN", "schedYear", "schedYearN"]);
});

test("recurring item names are escaped in the settings list", () => {
  const src = read("app.js");
  const start = src.indexOf("function renderRecurringList(");
  assert.ok(start !== -1, "renderRecurringList missing");
  const body = src.slice(start, src.indexOf("\n  }\n", start));
  assert.match(body, /escapeHtml\(item\.name\)/);
});

test("the idle warning also moves into the recurring dialog", () => {
  const app = read("app.js");
  assert.match(app, /function placeSessionWarning\(\)[\s\S]{0,700}recurringDialog/);
  assert.match(app, /el\("recurringDialog"\)\.addEventListener\("close", placeSessionWarning\)/);
});

test("the repeat count stays narrow so the unit picker fits beside it", () => {
  const html = read("index.html");
  const tag = html.match(/<input id="recInterval"[^>]*>/)[0];
  assert.doesNotMatch(tag, /\bw-full\b/, "w-full beats w-24 and pushes the unit picker out of the dialog");
  assert.match(tag, /\bw-24\b/);
});
