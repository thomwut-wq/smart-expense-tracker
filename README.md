# Smart Expense Tracker

A modern, self-contained single-page web app for tracking income and expenses.
Type transactions in plain English, see a live dashboard, and keep everything in
your browser — no backend, no data leaving your device.

![Smart Expense Tracker](screenshot.png)

## Features

- **User accounts** — sign in or create an account right on the home screen.
  Each account keeps its own private set of transactions. Passwords are hashed
  with a per-user salt (SHA-256 via the Web Crypto API) and never stored in
  plaintext. Sign out from the header at any time.
- **Dashboard** — Total Income, Total Expenses, and Balance at a glance.
- **Category breakdown** — animated progress bars showing where your money goes
  (Food, Travel, Bills, Shopping, Entertainment, Health, Other).
- **Smart Input** — type natural language and it adds the transaction in one click
  (when no amount is detected, it falls back to pre-filling the manual form):
  - `Spent 150 baht on lunch today` → Expense · Food · 150 · "Lunch"
  - `Earned 5000 baht from freelance` → Income · Income · 5000 · "Freelance"
  - `Paid 1,250.50 for rent` → Expense · Bills · 1250.50 · "Rent"
  - `Received 5k salary` → Income · Income · 5000 · "Salary"
- **Manual form** fallback for full control.
- **Transaction history** table with per-row delete and "Clear all".
- **LocalStorage persistence** — data survives refreshes and restarts.
- **Responsive** — works on mobile, tablet, and desktop.

> **Security note:** accounts are stored locally in the browser. This is enough
> to keep transactions separated per user and to block casual snooping, but it
> is not a substitute for a real backend — anyone with full access to the
> browser can read the stored data. For a production app, move authentication
> and storage to a server.

## Tech

- HTML + [Tailwind CSS](https://tailwindcss.com/) (via CDN)
- Vanilla JavaScript (no build step, no framework)
- Web Crypto API for password hashing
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
index.html      # markup + Tailwind (auth screen + dashboard)
app.js          # UI logic, rendering, auth screen switching
auth.js         # user accounts: register/login/logout, password hashing
parser.js       # natural-language parser (shared, testable)
parser.test.js  # parser unit tests
server.js       # optional static file server (zero deps)
```
