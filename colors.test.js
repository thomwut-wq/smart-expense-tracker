// Every UI colour must come from the semantic tokens (tokens.css), so that
// themes and dark mode reach it. Raw Tailwind palette classes bypass both.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const PALETTE = /\b(?:[a-z0-9-]+:)*(?:bg|text|border|ring|from|via|to|divide|placeholder|fill|stroke)-(?:slate|gray|violet|purple|fuchsia|pink|amber|emerald|rose|sky|indigo|teal|orange|green|red|black|white)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])/g;

// Literal white is fine on accent or gradient backgrounds (header, primary
// buttons, the auth logo tile), where it is not a surface.
const ALLOWED = new Set([
  "text-white",
  "bg-white/15", "bg-white/20", "bg-white/25", "bg-white/30", "bg-white/35",
  "hover:bg-white/25", "hover:bg-white/30", "hover:bg-white/35",
  "text-white/60", "text-white/70",
  "ring-white/20", "ring-white/30",
  // Header buttons darken the gradient, which keeps white text above AA.
  "bg-black/15", "hover:bg-black/25"
]);

function offenders(file) {
  const src = fs.readFileSync(path.join(__dirname, file), "utf8");
  const out = [];
  src.split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(PALETTE)) {
      if (!ALLOWED.has(m[0])) out.push(file + ":" + (i + 1) + " " + m[0]);
    }
  });
  return out;
}

test("index.html and app.js use only semantic colour tokens", () => {
  const found = offenders("index.html").concat(offenders("app.js"));
  assert.deepStrictEqual(found, [], found.length + " raw palette classes:\n" + found.join("\n"));
});

test("app.js draws charts without hard-coded hex fills or strokes", () => {
  const src = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.doesNotMatch(src, /(?:fill|stroke)=\\?["']#/);
});
