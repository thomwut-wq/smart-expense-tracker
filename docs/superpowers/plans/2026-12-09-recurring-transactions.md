# Recurring Transactions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users set up recurring income/expense items once; on each due date the app records them automatically (fixed + auto) or shows a "due" card to record or skip.

**Architecture:** Pure scheduling logic in a new `recurring.js` (browser + Node, like `txedit.js`). Items are stored per user in localStorage and synced through `sync.js`/`supabase.js` to a new table, following the categories pattern. `app.js` runs the due check on start, after each remote change and when the page becomes visible, adds transactions with deterministic ids `rec-<itemId>-<YYYY-MM-DD>`, and renders a Dashboard due card and a Settings section with an add/edit dialog.

**Tech Stack:** Vanilla ES5, Tailwind Play CDN classes and the existing semantic tokens, `node --test`, Supabase PostgREST.

**Spec:** `docs/superpowers/specs/2026-12-09-recurring-transactions-design.md`

## Global Constraints

- No new dependencies; ES5 syntax in browser files (`var`, `function`), as the rest of the app.
- All dates in recurring logic are local calendar days `YYYY-MM-DD`; a recorded occurrence's transaction `date` is that day at local noon as an ISO string (the app already reads date-only rows as local noon).
- Transaction id for an occurrence: `"rec-" + item.id + "-" + date`.
- Every visible string is in `i18n.js` in both `en` and `th`.
- Phone first: dialogs reuse the `txDialog` look (bottom sheet under `sm`, centred above); touch targets ≥ 44px; real `<button>`/`<label>`; inputs 16px on phones.
- Supabase DDL is run by the user in the SQL Editor; never via `apply_migration`.
- Test accounts and their data stay.

## Review Focus

1. **Before the user runs the SQL**, the `recurring` table returns 404: sync must keep working for the other tables, status must not turn to error, and recurring items stay local. (Task 2 test.)
2. **31st / 29 Feb schedules** across many months must not drift (31 Jan → 28 Feb → 31 Mar). (Task 1 test.)
3. **Two devices**, both running the due check for the same automatic occurrence, end with one transaction. (Task 2 test via deterministic id upsert.)
4. **Offline-created item** survives a pull that happens before its queued upload. (Task 2 test.)
5. **User deletes a recorded occurrence's transaction**: no card or auto-add brings it back. (Task 1 test.)

---

### Task 1: `recurring.js` scheduling logic

**Files:**
- Create: `recurring.js`, `recurring.test.js`

**Interfaces:**
- Produces (on `window.Recurring` / `module.exports`):
  - `normalize(input, today) -> item | null` — validates and fills an item from form values. Rules: `name` trimmed non-empty; `type` `"expense"|"income"`; `frequency` `"week"|"month"|"year"`; `interval` integer 1–52 for week, 1–12 otherwise; `startDate` valid `YYYY-MM-DD`; `endDate` null or ≥ `startDate`; `fixed` requires `amount > 0`; `auto` forced `false` unless `fixed`; `amount` rounded to 2 dp or `null`; keeps `id` if given else `"r_" + random`; new items get `handledThrough` = day before `startDate`, `doneDates` `[]`; `updatedAt` = now ISO.
  - `occurrences(item, after, through) -> string[]` — dates `d` with `after < d <= through` (`after` may be `null`), stopping at `endDate`; computed from `startDate` by step index (never from the previous date); month/year clamp to the month's last day.
  - `pending(item, today, txIds) -> string[]` — occurrences `> handledThrough`, `<= today`, not in `doneDates`, and whose `txId` is not a key of `txIds`; oldest first.
  - `markDone(item, date) -> item` — new object; adds `date` to `doneDates`, then advances `handledThrough` across consecutive done occurrences and drops those from `doneDates`; sets `updatedAt`.
  - `txId(item, date) -> string`.
  - `toTransaction(item, date, amount) -> {id, type, amount, category, description, date}` — `description` = item name, `date` = local-noon ISO of `date`.
  - `lastAmount(item, transactions) -> number | null` — amount of the latest-dated transaction whose id starts with `"rec-" + item.id + "-"`, else `item.amount`, else `null`.
  - `reschedule(oldItem, newItem, today) -> item` — if `frequency`, `interval` or `startDate` changed: `handledThrough = today`, `doneDates = []`; otherwise keeps the old handled state.
  - `runDue(items, transactions, today) -> {items, added, cards}` — for `auto` items: each pending date becomes a transaction in `added` and is marked done; other items: each pending date becomes `{itemId, date, name, type, fixed, amount}` in `cards` (`amount` = item amount if fixed else `lastAmount`), sorted by date then name. `items` is the updated list (unchanged objects where nothing happened).
  - `nextDue(item, today) -> string | null` — the earliest occurrence after `handledThrough` not in `doneDates` (may be ≤ today), or `null` after `endDate`.
  - `todayLocal(now?: Date) -> "YYYY-MM-DD"`.

- [ ] **Step 1: Write the failing tests** in `recurring.test.js` (names and key assertions):
  - `monthly on the 31st clamps and does not drift`: start `2027-01-31`, monthly, `occurrences(item, null, "2027-05-31")` → `["2027-01-31","2027-02-28","2027-03-31","2027-04-30","2027-05-31"]`.
  - `leap day yearly`: start `2028-02-29`, yearly → `2029-02-28`, `2032-02-29`.
  - `every 2 weeks`: start `2026-12-04` → `2026-12-18`, `2027-01-01`.
  - `every 3 months`, `end date is inclusive and stops the schedule`.
  - `pending skips handled, done and already-recorded dates`: txIds containing `rec-r1-2026-12-05` removes that date.
  - `markDone out of order then in order compacts doneDates`.
  - `a deleted recorded transaction does not come back`: after `markDone`, `pending` with an empty `txIds` excludes the date.
  - `runDue adds automatic items once and is idempotent`: running twice on the result adds nothing new.
  - `runDue makes cards for non-automatic items, oldest first, with last amount for varying items`.
  - `normalize`: rejects empty name, fixed without amount, end before start, interval 0/13 months; forces `auto` false when not fixed; new item `handledThrough` = `2026-12-04` for start `2026-12-05`.
  - `reschedule moves handledThrough to today only when the schedule changes`.
  - `toTransaction uses local noon on the day`: `new Date(tx.date)` has local `getDate()` equal to the day and `getHours() === 12`, checked under `TZ` Asia/Bangkok, Pacific/Tongatapu and America/Los_Angeles via `process.env.TZ` set inside the test (as `sync.test.js` does).
- [ ] **Step 2:** `node --test recurring.test.js` — Expected: FAIL, `Cannot find module './recurring.js'`.
- [ ] **Step 3:** Implement `recurring.js` with the UMD wrapper of `txedit.js`. Date math on `YYYY-MM-DD` with `Date.UTC` (no local time) except `toTransaction`/`todayLocal`.
- [ ] **Step 4:** `node --test` — Expected: all pass.
- [ ] **Step 5:** Commit `Recurring: scheduling logic`.

### Task 2: Storage, sync and schema

**Files:**
- Modify: `supabase.js` (TABLES, fetch/upsert/delete, change marker), `sync.js` (KEYS, load/save/delete, queue, pull), `schema.sql`, `sync.test.js`

**Interfaces:**
- Consumes: item shape from Task 1.
- Produces:
  - `Supabase.fetchRecurring() -> Promise<item[] | null>` (`null` when the table does not exist: HTTP 404), `Supabase.upsertRecurring(items: item[])`, `Supabase.deleteRecurring(id)`. Row columns: `id, user_id, name, type, category, fixed, amount, auto, frequency, interval, start_date, end_date, handled_through, done_dates, updated_at` (snake_case ↔ the item's camelCase).
  - `Sync.loadRecurring() -> item[]`, `Sync.saveRecurring(items, changedIds?: string[])` (pushes the changed items, or all when omitted), `Sync.deleteRecurringRemote(id)`. Queue types `upsertRec` (data: item) and `deleteRec` (data: {id}).
  - `pullEverything` also pulls recurring: remote list replaces local, except local items with a queued `upsertRec` are kept as local; `changed.recurring` reported to `onDataChange`. When `fetchRecurring` resolves `null`, local items are left untouched and no error is recorded.
  - `fetchChangeMarker` includes `recurring` when the table exists and ignores it (no `null` marker) when it answers 404.
  - Local key `smart-expense-tracker:recurring:<username>`.

- [ ] **Step 1: Write the failing tests** in `sync.test.js` (add `recurring: {}` to the fake tables with key `["id"]`, and an option `noRecurringTable` that removes it):
  - `recurring items push, edit and delete`: save one, save edited, delete → server row reflects each; queue empty.
  - `recurring items pull to another device`: second app logged in as the same user gets the item via `pullAll`, `changed.recurring` true.
  - `an offline-created recurring item survives a pull before it uploads`: `failNext` makes the push fail (queued), then `pullAll` → item still in `loadRecurring()`.
  - `without the recurring table, sync keeps working and stays Synced`: `noRecurringTable`, save an item and a transaction, `pullAll` → transaction on server, `getStatus()` not `error`, item still local, a second poll with no changes downloads no table data.
  - `two devices recording the same occurrence leave one transaction`: both save a transaction with id `rec-r1-2026-12-05` → one server row.
- [ ] **Step 2:** `node --test sync.test.js` — Expected: new tests FAIL (`saveRecurring is not a function`).
- [ ] **Step 3:** Implement in `supabase.js` and `sync.js` following the categories code; `upsertRecurring` posts an array with `on_conflict=id`.
- [ ] **Step 4:** Add to `schema.sql`: table `smart_expense_tracker_recurring` (`id text primary key`, `user_id uuid not null references auth.users(id) on delete cascade`, `name text not null`, `type text not null check (type in ('income','expense'))`, `category text not null default 'Other'`, `fixed boolean not null default false`, `amount numeric(12,2)`, `auto boolean not null default false`, `frequency text not null check (frequency in ('week','month','year'))`, `interval int not null default 1 check (interval between 1 and 52)`, `start_date date not null`, `end_date date`, `handled_through date`, `done_dates date[] not null default '{}'`, `updated_at timestamptz not null default now()`), index on `user_id`, comment, RLS enable plus select/insert/update/delete own policies, and the same `updated_at` touch trigger the other tables use.
- [ ] **Step 5:** `node --test` — Expected: all pass.
- [ ] **Step 6:** Commit `Recurring: storage and sync`.

### Task 3: Due check and Dashboard card

**Files:**
- Modify: `app.js`, `index.html`, `i18n.js`, `sw.js` (add `./recurring.js`, bump cache), `app.test.js`

**Interfaces:**
- Consumes: `Recurring.runDue`, `Recurring.markDone`, `Recurring.toTransaction`, `Recurring.txId`, `Sync.loadRecurring/saveRecurring`.
- Produces in `app.js`: `state.recurring` (item list), `loadRecurring()`, `saveRecurring(changedIds)`, `runRecurring()` (runs `runDue`, inserts `added` into `state.transactions` without changing their ids, saves, stores `state.dueCards`, re-renders), `recordDue(itemId, date, amount)`, `skipDue(itemId, date)`, `renderDueCard()`.
- `runRecurring()` is called after `load()` in `showAppScreen`, in `applyRemoteChanges` (after reloading what changed, including `changed.recurring`), and on `visibilitychange` to visible.

- [ ] **Step 1: Write the failing tests** in `app.test.js`: `index.html loads recurring.js before app.js`; `the service worker caches recurring.js`; `the dashboard has a due section with a live region` (`id="dueSection"` containing `aria-live="polite"` list `id="dueList"`); i18n keys `dueTitle, record, skip, dueAmountLabel, recordedToast, varies` exist in both languages (the existing parity test covers en/th).
- [ ] **Step 2:** `node --test app.test.js` — Expected: FAIL.
- [ ] **Step 3:** Add the hidden `dueSection` at the top of the Dashboard panel: heading "Due" with count; one row per card: name, due date (`formatDate`), fixed amount text or a number input (`inputmode="decimal"`, label "Amount for <name>", prefilled), **Record** and **Skip** buttons. Record validates amount > 0 (same message as the edit dialog), adds `Recurring.toTransaction` via the same path as `addTransaction` but keeping the id, marks done, saves both, re-renders, and announces via the existing toast/announce pattern. Skip marks done only. Build rows with DOM APIs or `escapeHtml` (names are user text).
- [ ] **Step 4:** `node --test` — Expected: all pass.
- [ ] **Step 5:** Commit `Recurring: due check and dashboard card`.

### Task 4: Settings section and add/edit dialog

**Files:**
- Modify: `app.js`, `index.html`, `i18n.js`, `app.test.js`

**Interfaces:**
- Consumes: `Recurring.normalize`, `Recurring.reschedule`, `Recurring.nextDue`, `Recurring.pending`, `saveRecurring`, `runRecurring`, `Sync.deleteRecurringRemote`.
- Produces: `renderRecurringList()`, `openRecurringDialog(id?)`, `describeSchedule(item) -> string` (e.g. th "ทุกเดือน วันที่ 5", "ทุก 2 สัปดาห์ วันศุกร์", "ทุกปี 5 ธ.ค."; en "Every month on the 5th", "Every 2 weeks on Friday", "Every year on 5 Dec").

- [ ] **Step 1: Write the failing tests** in `app.test.js`: settings has `id="recurringSection"` with an add button `id="addRecurringBtn"`; `<dialog id="recurringDialog">` with labelled inputs `recName, recTypeExpense, recTypeIncome, recCategory, recInterval, recFrequency, recStart, recEnd, recFixed, recAmount, recAuto`; `recAuto` has `aria-describedby` pointing to a hint; i18n keys `recurring, recurringDesc, addRecurring, editRecurring, recName, recEvery, weeks, months, years, recStart, recEnd, recFixed, recAuto, recAutoHint, recBackfill, recNext, recDelete, recNone` exist.
- [ ] **Step 2:** `node --test app.test.js` — Expected: FAIL.
- [ ] **Step 3:** Settings section above Categories: list sorted by `nextDue` (name, amount or "varies", `describeSchedule`, next due date, tap row → edit). Dialog styled like `txDialog`. Behaviour: `recAuto` disabled and unticked while `recFixed` is unticked; `recAmount` required when fixed; when the start date is in the past show `recBackfill` with the count `Recurring.pending(normalized, today, {}).length`; save = `normalize` (+ `reschedule` when editing), turning auto on records that item's pending cards via `runRecurring`; delete asks `confirm`-free two-step (button turns into "Tap again to delete") and keeps recorded transactions. Category select uses the existing category options filtered by type.
- [ ] **Step 4:** `node --test` — Expected: all pass.
- [ ] **Step 5:** Commit `Recurring: settings and edit dialog`.

### Task 5: End-to-end check and PR

- [ ] Browser, localhost, an existing local test account the user signs into (or local-only mode): create Netflix 419 monthly fixed not-auto with a start date 2 months ago → 3 cards (backfill hint said 3); Record one, Skip one; create a fixed auto item → transactions appear once, reload adds nothing; varying item card prefilled with the last amount; delete a recorded transaction → no card returns; at 390px and 768px nothing overflows; dark mode; Thai and English; keyboard through the dialog.
- [ ] After the user runs the SQL: two tabs signed in to `synctest`, create an item in one → appears in the other; both run the due check → one transaction on the server.
- [ ] `node --test` all pass; PR with the SQL block in the description; do not merge.
