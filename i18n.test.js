const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Load i18n.js as the browser does, with a saved language and a page whose
// <html lang> still says "en" (the value in index.html).
function loadPage(savedLang) {
  const html = { lang: "en" };
  const ctx = {
    localStorage: { getItem: () => savedLang, setItem: () => {} },
    navigator: { language: "en-US" },
    document: { documentElement: html, querySelectorAll: () => [] }
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "i18n.js"), "utf8"), ctx, { filename: "i18n.js" });
  return { I18n: ctx.I18n, html };
}

// The :lang(th) font rules and screen readers both read <html lang>. On a
// fresh page load app.js only calls applyTranslations(), so it must set it.
test("applyTranslations sets <html lang> to the saved language", () => {
  const { I18n, html } = loadPage("th");
  I18n.applyTranslations();
  assert.strictEqual(html.lang, "th");
});
