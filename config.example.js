/*
 * Supabase configuration for Smart Expense Tracker.
 *
 * 1. Copy this file to config.js:
 *      cp config.example.js config.js
 *
 * 2. Edit config.js and paste your Supabase URL + anon key:
 *      - Go to https://supabase.com → your project → Settings → API
 *      - Copy "Project URL" and "anon public" key
 *
 * 3. Run schema.sql in the Supabase SQL Editor.
 *
 * 4. Restart the app — it will auto-detect config.js and enable sync.
 *
 * NOTE: config.js is in .gitignore — never commit your real keys.
 */
window.SUPABASE_CONFIG = {
  url: "https://YOUR-PROJECT.supabase.co",
  anonKey: "YOUR-ANON-KEY"
};
