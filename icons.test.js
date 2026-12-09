// Home-screen icons: iOS ignores SVG touch icons, and Android masks
// "maskable" icons to its own shape, so both need their own files.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const manifest = JSON.parse(read("manifest.json"));

// Width and height from a PNG's IHDR chunk.
function pngSize(file) {
  const buf = fs.readFileSync(path.join(__dirname, file));
  assert.strictEqual(buf.toString("hex", 0, 8), "89504e470d0a1a0a", file + " is not a PNG");
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test("iOS gets a 180px PNG touch icon", () => {
  const m = read("index.html").match(/<link rel="apple-touch-icon"[^>]*href="\.\/([^"]+)"/);
  assert.ok(m, "apple-touch-icon link missing");
  assert.match(m[1], /\.png$/);
  assert.deepStrictEqual(pngSize(m[1]), [180, 180]);
});

test("the manifest lists 192px and 512px PNGs and a separate maskable icon", () => {
  const icons = manifest.icons;
  for (const size of [192, 512]) {
    const icon = icons.find((i) => i.type === "image/png" && i.sizes === size + "x" + size && i.purpose === "any");
    assert.ok(icon, "no " + size + "px PNG icon");
    assert.deepStrictEqual(pngSize(icon.src.replace("./", "")), [size, size]);
  }
  const maskable = icons.find((i) => i.purpose === "maskable");
  assert.ok(maskable, "no maskable icon");
  assert.deepStrictEqual(pngSize(maskable.src.replace("./", "")), [512, 512]);
  assert.ok(!icons.some((i) => /any maskable/.test(i.purpose || "")), "one file should not serve both purposes");
});

test("every manifest icon and the touch icon are in the offline shell", () => {
  const sw = read("sw.js");
  const files = manifest.icons.map((i) => i.src).concat(["./apple-touch-icon.png"]);
  for (const f of files) assert.ok(sw.includes('"' + f + '"'), f + " missing from sw.js SHELL");
});

test("the manifest matches the app: violet theme colour, cloud sync mentioned", () => {
  assert.strictEqual(manifest.theme_color, "#6d28d9");
  assert.doesNotMatch(manifest.description, /stored locally/);
});

test("tab icon: favicon.ico fallback plus a versioned SVG so caches refetch it", () => {
  const html = read("index.html");
  const ico = fs.readFileSync(path.join(__dirname, "favicon.ico"));
  assert.strictEqual(ico.readUInt16LE(2), 1, "favicon.ico is not an ICO file");
  assert.ok(ico.readUInt16LE(4) >= 2, "favicon.ico should hold 16px and 32px images");
  assert.match(html, /<link rel="icon" href="\.\/favicon\.ico\?v=\d+" sizes="32x32" \/>/);
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\.\/icon\.svg\?v=\d+" \/>/);
  assert.ok(read("sw.js").includes('"./favicon.ico"'), "favicon.ico missing from sw.js SHELL");
});
