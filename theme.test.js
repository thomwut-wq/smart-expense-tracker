const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// The Tailwind Play CDN rebuilds all CSS whenever tailwind.config changes.
// Doing that while the page renders its first rows let a partial rebuild
// win, and returning users saw an unstyled page. Applying or switching a
// theme must therefore never touch tailwind.config.
// opts: a stored theme id (string), or { theme, mode, systemDark,
// storageThrows } for the stored theme and mode, the OS colour scheme and a
// browser that blocks storage.
function loadTheme(opts) {
  if (typeof opts === "string" || opts === undefined) opts = { theme: opts };
  const writes = [];
  const watch = (obj, at) => new Proxy(obj, {
    get: (o, k) => (o[k] && typeof o[k] === "object") ? watch(o[k], at + "." + String(k)) : o[k],
    set: (o, k, v) => { writes.push(at + "." + String(k)); o[k] = v; return true; }
  });
  const styleProps = {};
  const store = {
    "smart-expense-tracker:theme": opts.theme == null ? null : opts.theme,
    "smart-expense-tracker:mode": opts.mode == null ? null : opts.mode
  };
  const classes = new Set();
  const media = { matches: !!opts.systemDark, listeners: [] };
  media.addEventListener = (type, fn) => { if (type === "change") media.listeners.push(fn); };
  const meta = { content: null, setAttribute: (k, v) => { meta[k] = v; } };
  const ctx = {
    tailwind: watch({ config: { theme: { extend: { colors: {} } } } }, "tailwind"),
    localStorage: {
      getItem: (k) => { if (opts.storageThrows) throw new Error("blocked"); return store[k] == null ? null : store[k]; },
      setItem: (k, v) => { if (opts.storageThrows) throw new Error("blocked"); store[k] = String(v); }
    },
    matchMedia: (q) => { assert.strictEqual(q, "(prefers-color-scheme: dark)"); return media; },
    document: {
      documentElement: {
        style: { setProperty: (k, v) => { styleProps[k] = v; }, colorScheme: "" },
        classList: {
          toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); return on; },
          contains: (c) => classes.has(c)
        }
      },
      querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? meta : null)
    }
  };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "theme.js"), "utf8"), ctx, { filename: "theme.js" });
  return { Theme: ctx.Theme, writes, styleProps, store, classes, media, meta, root: ctx.document.documentElement };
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

test("resolveMode: an explicit choice wins, Auto follows the system", () => {
  const { Theme } = loadTheme();
  assert.strictEqual(Theme.resolveMode("dark", false), "dark");
  assert.strictEqual(Theme.resolveMode("dark", true), "dark");
  assert.strictEqual(Theme.resolveMode("light", true), "light");
  assert.strictEqual(Theme.resolveMode("light", false), "light");
  assert.strictEqual(Theme.resolveMode("auto", true), "dark");
  assert.strictEqual(Theme.resolveMode("auto", false), "light");
  assert.strictEqual(Theme.resolveMode(null, true), "dark");
  assert.strictEqual(Theme.resolveMode("junk", true), "dark");
});

test("a stored Dark mode is applied as soon as theme.js loads", () => {
  const { classes, root, Theme } = loadTheme({ theme: "emerald", mode: "dark" });
  assert.ok(classes.has("dark"));
  assert.strictEqual(root.style.colorScheme, "dark");
  assert.strictEqual(Theme.isDark(), true);
});

test("Light mode on a dark system stays light", () => {
  const { classes, root } = loadTheme({ mode: "light", systemDark: true });
  assert.ok(!classes.has("dark"));
  assert.strictEqual(root.style.colorScheme, "light");
});

test("Auto follows the system when it switches while the app is open", () => {
  const { classes, media } = loadTheme({ mode: "auto", systemDark: false });
  assert.ok(!classes.has("dark"));
  assert.strictEqual(media.listeners.length, 1);
  media.matches = true;
  media.listeners[0]({ matches: true });
  assert.ok(classes.has("dark"));
});

test("blocked storage falls back to Violet and Auto without throwing", () => {
  const { Theme, styleProps } = loadTheme({ storageThrows: true, systemDark: true });
  assert.strictEqual(Theme.get(), "violet");
  assert.strictEqual(Theme.getMode(), "auto");
  assert.strictEqual(Theme.isDark(), true);
  assert.strictEqual(styleProps["--accent-solid"], "124 58 237");
  assert.doesNotThrow(() => Theme.setMode("dark"));
});

test("setMode stores the choice; an invalid value becomes Auto", () => {
  const { Theme, store, classes } = loadTheme();
  Theme.setMode("dark");
  assert.strictEqual(store["smart-expense-tracker:mode"], "dark");
  assert.ok(classes.has("dark"));
  Theme.setMode("nope");
  assert.strictEqual(store["smart-expense-tracker:mode"], "auto");
  assert.strictEqual(Theme.getMode(), "auto");
});

test("the address-bar colour continues the header in light mode", () => {
  const { meta } = loadTheme({ theme: "emerald", mode: "light" });
  assert.strictEqual(meta.content, "#047857");
});

test("switching theme in dark mode writes that theme's dark accents", () => {
  const { Theme, styleProps } = loadTheme({ mode: "dark" });
  Theme.set("emerald");
  assert.strictEqual(styleProps["--accent-fg"], "52 211 153");
  assert.strictEqual(styleProps["--accent-solid"], "4 120 87");
  assert.strictEqual(styleProps["--canvas"], "11 18 32");
});

test("leaving dark mode restores the light accents", () => {
  const { Theme, styleProps } = loadTheme({ theme: "emerald", mode: "dark" });
  Theme.setMode("light");
  assert.strictEqual(styleProps["--accent-fg"], "4 120 87");
});

test("the dark address-bar colour is the dark canvas from tokens.css", () => {
  const css = fs.readFileSync(path.join(__dirname, "tokens.css"), "utf8");
  const ch = css.match(/html\.dark\s*\{[^}]*--canvas:\s*([^;]+);/)[1].trim().split(/\s+/);
  const hex = "#" + ch.map(n => Number(n).toString(16).padStart(2, "0")).join("");
  assert.strictEqual(loadTheme({ mode: "dark" }).meta.content, hex);
});

test("the Amber theme is gone; someone who had chosen it gets Violet", () => {
  const { Theme, styleProps } = loadTheme("amber");
  assert.ok(!("amber" in Theme.getThemes()));
  assert.deepStrictEqual(Object.keys(Theme.getThemes()), ["indigo", "emerald", "rose", "sky", "violet", "teal", "slate"]);
  assert.strictEqual(Theme.get(), "violet");
  assert.strictEqual(styleProps["--accent-600"], "124 58 237");
});
