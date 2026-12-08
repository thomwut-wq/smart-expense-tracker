# Smart Expense Tracker

A modern single-page web app for tracking income and expenses. Type transactions
in plain English, see a live dashboard, and keep everything in your browser — or
sync across devices with Supabase (optional).

![Smart Expense Tracker](screenshot.png)

## Features

### User Accounts
- Sign in or create an account right on the home screen
- Each account keeps its own private set of transactions
- Passwords are hashed with a per-user salt (SHA-256 via Web Crypto API)
- Supabase Auth supported (optional) — credentials sync across devices
- Sign out from the header at any time

### Tab Navigation
The app is organized into four clean tabs:
- **Dashboard** — summary cards, smart input, reports, spending trend chart, and category breakdown
- **Transactions** — manual form and transaction history with search/filter
- **Budgets** — monthly budget tracking with progress bars and status badges
- **Settings** — custom categories and backup/restore

### Smart Input
Type natural language and it adds the transaction in one click:
- `Spent 150 baht on lunch today` → Expense · Food · 150 · "Lunch"
- `Earned 5000 baht from freelance` → Income · Income · 5000 · "Freelance"
- `Paid 1,250.50 for rent` → Expense · Bills · 1250.50 · "Rent"
- `Received 5k salary` → Income · Income · 5000 · "Salary"

### Dashboard
- Total Income, Total Expenses, and Balance cards with pastel gradients
- Reports with week/month toggle, period navigation, and top categories
- Spending trend line chart (income vs. expenses over time)
- Expenses by category breakdown with animated progress bars

### Budgets
- Set monthly spending limits per category
- Visual progress bars with color-coded status (on track / near limit / over budget)
- Compared with current month's spend in real time

### Custom Categories
- Add your own categories with custom colors
- Define keywords for Smart Input auto-detection
- Edit or delete categories at any time

### Backup & Restore
- Export transactions to JSON or CSV
- Import from file (merge with existing or replace all)

### Session Timeout
- Auto-logout after 15 minutes of inactivity
- 60-second warning banner with "Stay signed in" option
- Activity tracking (mouse, keyboard, touch, scroll)

### Design
- **Friendly Pastel** UI style with Inter font
- Gradient buttons, rounded cards, glassmorphism auth screen
- 8 built-in color themes (Violet, Indigo, Emerald, Rose, Amber, Sky, Teal, Slate)
- Sync status indicator in header (Synced / Offline / Local)
- Responsive — works on mobile, tablet, and desktop
- PWA-ready with offline support via service worker

### Bilingual (Thai/English)
- Full UI translation with a single click
- Toggle language from the header

> **Security note:** without Supabase, accounts are stored locally in the browser.
> This is enough to keep transactions separated per user and to block casual
> snooping, but it is not a substitute for a real backend. With Supabase
> configured, authentication and data storage move to the cloud with Row Level
> Security (RLS) — users can only access their own data.

## Tech

- HTML + [Tailwind CSS](https://tailwindcss.com/) (via CDN)
- Vanilla JavaScript (no build step, no framework)
- Web Crypto API for password hashing (local mode)
- [Supabase](https://supabase.com) for optional cloud auth + sync (REST API via `fetch()`, zero npm deps)
- SVG logo (no external image dependencies)
- PWA-ready with service worker for offline support
- Optional zero-dependency Node static server for local serving

## Run it

The app is fully static. Either open `index.html` directly in a browser, or
serve it:

```bash
npm start        # serves at http://localhost:3000
```

## Natural-language parsing

The parser lives in `parser.js` and is shared between the browser and the test
suite. It extracts:

- **Amount** — supports `1,250.50`, `5k`, currency words like `baht`/`thb`.
- **Type** — income vs. expense, inferred from verbs (`earned`, `spent`, …).
- **Category** — keyword matching (lunch→Food, taxi→Travel, rent→Bills, …).
- **Description** — the remaining meaningful words.

## Tests

```bash
npm test         # runs the Node built-in test runner against parser.js
```

## Project structure

```
index.html          # markup + Tailwind (auth screen + tabbed app)
app.js              # UI logic, rendering, tab navigation, session timeout
auth.js             # user accounts: register/login/logout, password hashing
parser.js           # natural-language parser (shared, testable)
parser.test.js      # parser unit tests
i18n.js             # bilingual support (Thai/English)
theme.js            # color theme presets and persistence
icon.svg            # app logo (bar chart + card + coin)
manifest.json       # PWA manifest
sw.js               # service worker for offline support
server.js           # optional static file server (zero deps)
supabase.js         # Supabase REST client (auth + CRUD + realtime polling)
sync.js             # sync manager (local ↔ remote, offline queue)
schema.sql          # Supabase database schema + RLS policies
config.example.js   # template for Supabase config (copy to config.js)
config.js           # your Supabase URL + key (gitignored)
```

## Cloud Sync with Supabase (optional)

By default, the app uses LocalStorage only — data stays in the browser.
To enable cross-device sync, connect a free [Supabase](https://supabase.com) project:

### Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com) (free tier: 500MB)

2. **Run the schema** — go to SQL Editor in Supabase, paste the contents of
   `schema.sql` and click Run. This creates the `smart_expense_tracker_transactions`,
   `_budgets`, `_categories`, and `_profiles` tables with Row Level Security
   policies. Every object is prefixed with `smart_expense_tracker_` so the app
   can share a Supabase project with other apps (keep it in sync with
   `TABLE_PREFIX` in `supabase.js`).

3. **Configure Auth settings** — go to Authentication → Providers → Email:
   - **Enable Email provider** → ON
   - **Allow new users to sign up** → ON
   - **Confirm email** → OFF (so users can log in immediately without
     email verification)

4. **Get your API keys** — go to Settings → API Keys (or Settings → API):
   - Copy the **Project URL** (e.g. `https://your-project.supabase.co`)
   - Copy the **Publishable key** (starts with `sb_publishable_...`)
   - > **Note:** If your project uses legacy keys, copy the **anon public** key
     > instead (starts with `eyJ...`). Both work, but publishable keys are
     > recommended for new projects.
   - > **Never** use the **secret key** (`sb_secret_...`) in frontend code —
     > it bypasses Row Level Security and must only be used on a server.

5. **Create your config file:**
   ```bash
   cp config.example.js config.js
   ```
   Edit `config.js` and paste your Supabase URL + publishable key:
   ```js
   window.SUPABASE_CONFIG = {
     url: "https://your-project.supabase.co",
     anonKey: "sb_publishable_your-key-here"
   };
   ```

6. **Restart the app** — it auto-detects `config.js` and enables sync.
   The header indicator should change from 💾 Local to ☁️ Synced after login.

### How it works

```
Browser (app.js)
  ├── LocalStorage (cache — instant reads, works offline)
  └── sync.js (background sync)
        ├── push: local → Supabase (on every write)
        ├── pull: Supabase → local (checked every 10 seconds)
        └── offline queue: pending writes synced when back online
              └── supabase.js (REST API via fetch, zero deps)
                    └── Supabase (PostgreSQL + Auth + RLS + Realtime)
```

- **Local-first** — all reads come from LocalStorage (instant, works offline)
- **Background sync** — writes are pushed to Supabase automatically
- **Periodic pull** — every 10 seconds the app asks Supabase for each table's
  row count and latest `updated_at` (a few bytes) and downloads the tables only
  when that changed. Hidden tabs do not poll; showing the tab checks at once.
  This keeps an open app well inside the free plan's egress.
- **Offline queue** — changes made offline are queued and synced when back online
- **Conflict resolution** — last-write-wins by row ID
- **Security** — Row Level Security (RLS) ensures users only see their own data
- **No new dependencies** — uses `fetch()` directly, no npm install needed
- **Backward compatible** — without `config.js`, app works as before (pure LocalStorage)

### Sync status indicator

The header shows the current sync status:
- **☁️ Synced** — connected to Supabase, data syncing
- **📡 Offline** — no internet, changes will sync when back online
- **💾 Local** — no Supabase configured, pure LocalStorage mode

### Without Supabase

If `config.js` is not present, the app works exactly as before — pure LocalStorage, no cloud sync. This is the default behavior.

## Version

Current version: **v1.3.0** — Cloud sync with Supabase + local-first offline support.
