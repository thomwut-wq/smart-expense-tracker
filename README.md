# Smart Expense Tracker

A modern, self-contained single-page web app for tracking income and expenses.
Type transactions in plain English, see a live dashboard, and keep everything in
your browser — no backend, no data leaving your device.

![Smart Expense Tracker](screenshot.png)

## Features

### User Accounts
- Sign in or create an account right on the home screen
- Each account keeps its own private set of transactions
- Passwords are hashed with a per-user salt (SHA-256 via Web Crypto API)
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
- Responsive — works on mobile, tablet, and desktop
- PWA-ready with offline support via service worker

### Bilingual (Thai/English)
- Full UI translation with a single click
- Toggle language from the header

> **Security note:** accounts are stored locally in the browser. This is enough
> to keep transactions separated per user and to block casual snooping, but it
> is not a substitute for a real backend — anyone with full access to the
> browser can read the stored data. For a production app, move authentication
> and storage to a server.

## Tech

- HTML + [Tailwind CSS](https://tailwindcss.com/) (via CDN)
- Vanilla JavaScript (no build step, no framework)
- Web Crypto API for password hashing
- SVG logo (no external image dependencies)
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
index.html      # markup + Tailwind (auth screen + tabbed app)
app.js          # UI logic, rendering, tab navigation, session timeout
auth.js         # user accounts: register/login/logout, password hashing
parser.js       # natural-language parser (shared, testable)
parser.test.js  # parser unit tests
i18n.js         # bilingual support (Thai/English)
theme.js        # color theme presets and persistence
icon.svg        # app logo (bar chart + card + coin)
manifest.json   # PWA manifest
sw.js           # service worker for offline support
server.js       # optional static file server (zero deps)
```

## Version

Current version: **v1.2.0** — UI redesign with tab navigation, pastel theme, and new logo.
