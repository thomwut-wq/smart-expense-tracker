const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// The Tailwind Play CDN rebuilds all CSS whenever tailwind.config changes.
// Doing that while the page renders its first rows let a partial rebuild
// win, and returning users saw an unstyled page. Applying or switching a
// theme must therefore never touch tailwind.config.
function loadTheme(stored) {
  const writes = [];
  const watch = (obj, at) => new Proxy(obj, {
    get: (o, k) => (o[k] && typeof o[k] === "object") ? watch(o[k], at + "." + String(k)) : o[k],
    set: (o, k, v) => { writes.push(at + "." + String(k)); o[k] = v; return true; }
  });
  const styleProps = {};
  const ctx = {
    tailwind: watch({ config: { theme: { extend: { colors: { brand: {} } } } } }, "tailwind"),
    localStorage: { getItem: () => (stored === undefined ? null : stored), setItem: () => {} },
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
  const violet = styleProps["--accent-600"];
  Theme.set("emerald");
  assert.ok(violet && styleProps["--accent-600"] && styleProps["--accent-600"] !== violet);
});

test("hexToChannels turns a hex colour into space-separated RGB channels", () => {
  const { Theme } = loadTheme();
  assert.strictEqual(Theme.hexToChannels("#7c3aed"), "124 58 237");
});

test("a theme writes its accent and partner ramps as channels", () => {
  const { Theme, styleProps } = loadTheme();
  Theme.set("emerald");
  assert.strictEqual(styleProps["--accent-600"], "5 150 105");
  assert.strictEqual(styleProps["--accent2-600"], "13 148 136");
});

test("every theme has the full accent ramp and a partner ramp", () => {
  const { Theme } = loadTheme();
  const hex = /^#[0-9a-f]{6}$/;
  for (const [id, t] of Object.entries(Theme.getThemes())) {
    for (const k of [50, 100, 300, 400, 500, 600, 700, 800]) assert.match(t.colors[k], hex, id + " colors." + k);
    for (const k of [50, 500, 600, 700]) assert.match(t.partner[k], hex, id + " partner." + k);
  }
});

test("the stored theme is applied as soon as theme.js loads", () => {
  const { styleProps } = loadTheme("rose");
  assert.strictEqual(styleProps["--accent-600"], "225 29 72");
});

test("a theme writes its contrast-checked text and button shades", () => {
  const { Theme, styleProps } = loadTheme();
  Theme.set("emerald");
  assert.strictEqual(styleProps["--accent-fg"], "4 120 87");
  assert.strictEqual(styleProps["--accent-solid"], "4 120 87");
  assert.strictEqual(styleProps["--accent2-solid"], "15 118 110");
  Theme.set("violet");
  assert.strictEqual(styleProps["--accent-fg"], "124 58 237");
});
