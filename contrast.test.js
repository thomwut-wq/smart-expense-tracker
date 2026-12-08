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
  check(fails, "white on warning-700 (session banner)", "#ffffff", light["warning-700"]);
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
