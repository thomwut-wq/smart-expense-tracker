const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

// ---- G: env values are escaped when written into config.js ---------------
test("G: build.js writes a valid config.js even with quotes in env values", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "build-test-"));
  fs.copyFileSync(path.join(__dirname, "build.js"), path.join(dir, "build.js"));
  const url = 'https://x.supabase.co"; alert(1); "';
  const key = "sb_publishable_abc\n";
  execFileSync(process.execPath, [path.join(dir, "build.js")], {
    env: Object.assign({}, process.env, { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key })
  });
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(dir, "config.js"), "utf8"), ctx);
  assert.strictEqual(ctx.window.SUPABASE_CONFIG.url, url);
  assert.strictEqual(ctx.window.SUPABASE_CONFIG.anonKey, key);
});
