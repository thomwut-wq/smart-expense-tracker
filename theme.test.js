const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// The Tailwind Play CDN rebuilds all CSS whenever tailwind.config changes.
// Doing that while the page renders its first rows let a partial rebuild
// win, and returning users saw an unstyled page. Applying or switching a
// theme must therefore never touch tailwind.config.
function loadTheme() {
  const writes = [];
  const watch = (obj, at) => new Proxy(obj, {
    get: (o, k) => (o[k] && typeof o[k] === "object") ? watch(o[k], at + "." + String(k)) : o[k],
    set: (o, k, v) => { writes.push(at + "." + String(k)); o[k] = v; return true; }
  });
  const styleProps = {};
  const ctx = {
    tailwind: watch({ config: { theme: { extend: { colors: { brand: {} } } } } }, "tailwind"),
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {
      documentElement: { style: { setProperty: (k, v) => { styleProps[k] = v; } } },
      querySelector: () => null
    }
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "theme.js"), "utf8"), ctx, { filename: "theme.js" });
  return { Theme: ctx.Theme, writes, styleProps };
}

test("applying a theme does not touch tailwind.config", () => {
  const { Theme, writes } = loadTheme();
  Theme.apply();
  Theme.set("emerald");
  assert.deepStrictEqual(writes, []);
});

test("themes still switch colors through CSS variables", () => {
  const { Theme, styleProps } = loadTheme();
  Theme.set("violet");
  const violet = styleProps["--brand-600"];
  Theme.set("emerald");
  assert.ok(violet && styleProps["--brand-600"] && styleProps["--brand-600"] !== violet);
});
