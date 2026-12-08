const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "tokens.css"), "utf8");

// Run index.html's inline Tailwind config script against a fake tailwind
// object and return every colour value it configures.
function configuredColors() {
  const script = html.match(/<script>\s*([\s\S]*?tailwind\.config\s*=[\s\S]*?)<\/script>/);
  assert.ok(script, "inline tailwind.config script not found");
  const ctx = { tailwind: {} };
  vm.runInNewContext(script[1], ctx);
  const out = [];
  (function walk(o) {
    for (const v of Object.values(o)) typeof v === "string" ? out.push(v) : walk(v);
  })(ctx.tailwind.config.theme.extend.colors);
  return out;
}

function rootBlock() {
  const m = css.match(/:root\s*\{([^}]*)\}/);
  assert.ok(m, ":root block missing in tokens.css");
  return m[1];
}

const WRITTEN_BY_THEME = /^--(accent|accent2)-|^--canvas$/;

test("every colour in the Tailwind config is a CSS-variable token that is defined", () => {
  const defined = new Set([...rootBlock().matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  const colors = configuredColors();
  assert.ok(colors.length > 20, "expected the semantic colours in the config");
  for (const c of colors) {
    const m = c.match(/^rgb\(var\((--[a-z0-9-]+)\) \/ <alpha-value>\)$/);
    assert.ok(m, "not a token colour: " + c);
    assert.ok(defined.has(m[1]) || WRITTEN_BY_THEME.test(m[1]), "undefined token " + m[1]);
  }
});

test("tokens.css values are RGB channels", () => {
  const css2 = rootBlock().replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of css2.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const parts = m[2].trim().split(/\s+/).map(Number);
    assert.strictEqual(parts.length, 3, m[1]);
    for (const n of parts) assert.ok(Number.isInteger(n) && n >= 0 && n <= 255, m[1] + " " + m[2]);
  }
});

test("tokens.css is in the offline shell", () => {
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /"\.\/tokens\.css"/);
});

test("dark mode overrides every neutral and every status tint and text shade", () => {
  const m = css.match(/html\.dark\s*\{([^}]*)\}/);
  assert.ok(m, "html.dark block missing in tokens.css");
  const dark = new Set([...m[1].matchAll(/(--[a-z0-9-]+)\s*:/g)].map(x => x[1]));
  const need = [...rootBlock().matchAll(/(--[a-z0-9-]+)\s*:/g)].map(x => x[1])
    .filter(v => !/-(400|500|600|solid)$/.test(v));
  assert.deepStrictEqual(need.filter(v => !dark.has(v)), []);
});
