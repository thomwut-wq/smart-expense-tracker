// WCAG AA: informational text needs 4.5:1 against what it sits on, in every
// theme. Values come from tokens.css and theme.js, so a token change that
// breaks readability fails here.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const Theme = require("./theme.js");

const AA = 4.5;
const css = fs.readFileSync(path.join(__dirname, "tokens.css"), "utf8");
const THEMES = Theme.getThemes();

function block(selector) {
  const m = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}"));
  assert.ok(m, selector + " block missing in tokens.css");
  const out = {};
  for (const v of m[1].replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out[v[1]] = "#" + v[2].trim().split(/\s+/).map(n => Number(n).toString(16).padStart(2, "0")).join("");
  }
  return out;
}

const light = block(":root");
const canvasOf = id => "#" + Theme.overWhite(THEMES[id].colors[50], 0.3)
  .split(" ").map(n => Number(n).toString(16).padStart(2, "0")).join("");

function check(fails, label, fg, bg, min) {
  const r = Theme.contrast(fg, bg);
  if (r < (min || AA)) fails.push(label + " " + fg + " on " + bg + " = " + r.toFixed(2));
}

test("contrast() matches the WCAG formula", () => {
  assert.strictEqual(Theme.contrast("#000000", "#ffffff").toFixed(2), "21.00");
  assert.strictEqual(Theme.contrast("#94a3b8", "#ffffff").toFixed(2), "2.56");
});

test("light mode: text tokens are readable on every surface", () => {
  const fails = [];
  const grounds = { surface: light.surface, sunken: light.sunken };
  for (const id of Object.keys(THEMES)) grounds["canvas(" + id + ")"] = canvasOf(id);
  for (const t of ["ink", "ink-2", "ink-3", "ink-4", "muted"]) {
    for (const [g, bg] of Object.entries(grounds)) check(fails, t + " on " + g, light[t], bg);
  }
  for (const t of ["positive-700", "negative-700", "warning-700"]) {
    const tint = t.replace(/-\d+$/, "-50");
    check(fails, t + " on surface", light[t], light.surface);
    check(fails, t + " on " + tint, light[t], light[tint]);
  }
  check(fails, "info-700 on info-100", light["info-700"], light["info-100"]);
  check(fails, "surface on ink-2 (dark buttons)", light.surface, light["ink-2"]);
  check(fails, "white on warning-solid (session banner)", "#ffffff", light["warning-solid"]);
  assert.deepStrictEqual(fails, []);
});

test("light mode: every theme's accent text and buttons are readable", () => {
  const fails = [];
  for (const [id, t] of Object.entries(THEMES)) {
    const fg = t.colors[t.fg];
    check(fails, id + " fg on white", fg, "#ffffff");
    check(fails, id + " fg on canvas", fg, canvasOf(id));
    check(fails, id + " fg on accent-50", fg, t.colors[50]);
    check(fails, id + " accent-700 on white", t.colors[700], "#ffffff");
    check(fails, id + " white on solid", "#ffffff", t.colors[t.solid]);
    check(fails, id + " white on partner solid", "#ffffff", t.partner[t.partner.solid]);
  }
  assert.deepStrictEqual(fails, []);
});

test("markup uses the readable text shades", () => {
  const files = ["index.html", "app.js"].map(f => [f, fs.readFileSync(path.join(__dirname, f), "utf8")]);
  const fails = [];
  for (const [f, src] of files) {
    src.split(/\r?\n/).forEach((line, i) => {
      const bad = line.match(/(?<![\w-])(?:[a-z-]+:)*(?:text-muted-2|fill-muted-2|text-positive-600|text-warning-600|text-negative-500|text-negative-600|text-accent-600)(?![\w-])/g) || [];
      // text-faint is decoration only: the "–" between the two date inputs.
      if (/text-faint/.test(line) && !/>–</.test(line)) bad.push("text-faint");
      for (const b of bad) fails.push(f + ":" + (i + 1) + " " + b);
    });
  }
  assert.deepStrictEqual(fails, []);
});

const dark = Object.assign({}, light, block("html.dark"));
const hexOf = ch => "#" + ch.split(" ").map(n => Number(n).toString(16).padStart(2, "0")).join("");

test("dark mode: text tokens are readable on every surface", () => {
  const fails = [];
  for (const t of ["ink", "ink-2", "ink-3", "ink-4", "muted"]) {
    for (const g of ["surface", "sunken", "subtle", "canvas"]) check(fails, t + " on " + g, dark[t], dark[g]);
  }
  for (const t of ["positive", "negative", "warning"]) {
    for (const g of ["surface", t + "-50", t + "-100"]) check(fails, t + "-700 on " + g, dark[t + "-700"], dark[g]);
  }
  check(fails, "info-700 on info-100", dark["info-700"], dark["info-100"]);
  check(fails, "surface on ink-2 (dark buttons)", dark.surface, dark["ink-2"]);
  check(fails, "white on warning-solid (session banner)", "#ffffff", dark["warning-solid"]);
  assert.deepStrictEqual(fails, []);
});

test("dark mode: every theme's accent text, borders and buttons are readable", () => {
  const fails = [];
  for (const id of Object.keys(THEMES)) {
    const a = {};
    for (const [k, v] of Object.entries(Theme.accentTokens(id, true))) a[k] = hexOf(v);
    check(fails, id + " fg on surface", a["accent-fg"], dark.surface);
    check(fails, id + " fg on canvas", a["accent-fg"], a.canvas);
    check(fails, id + " fg on accent-50", a["accent-fg"], a["accent-50"]);
    check(fails, id + " fg on accent-100", a["accent-fg"], a["accent-100"]);
    check(fails, id + " accent-700 on surface", a["accent-700"], dark.surface);
    check(fails, id + " active-tab border on surface", a["accent-600"], dark.surface, 3);
    check(fails, id + " white on solid", "#ffffff", a["accent-solid"]);
    check(fails, id + " white on partner solid", "#ffffff", a["accent2-solid"]);
  }
  assert.deepStrictEqual(fails, []);
});

test("the inactive Week/Month tab is readable on its grey track", () => {
  // The period toggle sits on bg-subtle, where muted is only 4.3:1.
  const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8") +
    fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const inactive = [...src.matchAll(/"(flex-1 rounded-xl[^"]*px-4 py-2[^"]*sm:flex-none)"/g)]
    .map(m => m[1]).filter(c => !/bg-surface/.test(c));
  assert.ok(inactive.length >= 3, "inactive tab classes not found");
  for (const c of inactive) assert.match(c, /(?<![\w-])text-ink-4(?![\w-])/, c);
  for (const set of [light, dark]) assert.ok(Theme.contrast(set["ink-4"], set.subtle) >= AA);
});

test("labels on tinted summary cards use ink-4, not muted", () => {
  // muted on a rose tint is 4.497:1, just under AA.
  const lines = fs.readFileSync(path.join(__dirname, "index.html"), "utf8").split(/\r?\n/);
  const fails = [];
  lines.forEach((line, i) => {
    if (!/from-(positive|negative|accent)-50(?!\d)/.test(line) || !/rounded-(2xl|3xl)/.test(line)) return;
    for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
      if (/<p class="[^"]*(?<![\w-])text-muted(?![\w-])/.test(lines[j])) fails.push("index.html:" + (j + 1));
    }
  });
  assert.deepStrictEqual(fails, []);
  for (const set of [light, dark]) {
    for (const t of ["positive-50", "negative-50"]) assert.ok(Theme.contrast(set["ink-4"], set[t]) >= AA, t);
  }
});

test("header: white text is readable on every stop of every theme's gradient", () => {
  const fails = [];
  for (const [id, t] of Object.entries(THEMES)) {
    for (const stop of t.gradient) check(fails, id + " white on header stop", "#ffffff", stop);
  }
  assert.deepStrictEqual(fails, []);
});

test("header: no faded white text, and button fills darken rather than lighten", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  assert.ok(header.length > 100, "header not found");
  // Translucent white text, or a white fill under white text, drops below AA.
  assert.deepStrictEqual(header.match(/(?<![\w-])(?:[a-z-]+:)*(?:text-white\/\d+|bg-white\/\d+)/g) || [], []);
});

test("inactive auth tab text and focused field borders are readable in every theme", () => {
  const fails = [];
  for (const [id, t] of Object.entries(THEMES)) {
    check(fails, id + " light ink-4 on accent-50", light["ink-4"], t.colors[50]);
    check(fails, id + " light focus border accent-600 on surface", t.colors[600], light.surface, 3);
    const a = {};
    for (const [k, v] of Object.entries(Theme.accentTokens(id, true))) a[k] = hexOf(v);
    check(fails, id + " dark ink-4 on accent-50", dark["ink-4"], a["accent-50"]);
  }
  assert.deepStrictEqual(fails, []);
});
