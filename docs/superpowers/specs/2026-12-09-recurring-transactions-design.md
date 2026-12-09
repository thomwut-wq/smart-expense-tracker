# Recurring transactions — design

Date: 2026-12-09 · Status: draft for approval

## Intent

The user pays the same bills on a schedule and is tired of typing them in
by hand. Some have the same amount every time (Netflix, YouTube, Claude,
house, car); some change every time (electricity, water). They want to set
each one up once and have the app either record it or remind them to, per
item, by their choice. They asked for schedules beyond monthly to be built
in now ("ทำเผื่อไว้").

Success: on a bill's due day the user sees it in the app without having
to remember it, records it with at most one tap (fixed amount) or by typing
one number (changing amount), and never sees it twice, even with the app
open on two devices.

## Goals

- The user creates, edits and deletes recurring items themselves.
- Each item: name, income or expense, category, schedule, amount.
- **Fixed amount** (tick box). Only a fixed-amount item can also tick
  **Record automatically**.
- Three behaviours, one per item:
  | Settings | On the due date |
  |---|---|
  | Changing amount | A "due" card asks for the amount, prefilled with the last amount recorded for this item |
  | Fixed, not automatic (default for fixed) | A "due" card shows the amount; one tap records it |
  | Fixed + automatic | The transaction is added with no card |
- Cards have **Record** and **Skip**. Skip clears that occurrence only.
- Schedules: every N weeks, every N months, every N years (N ≥ 1), from a
  start date, with an optional end date (e.g. a 48-month car loan).
- Missed occurrences (app not opened for a while) all catch up: automatic
  ones are added for each missed date; others get one card per date.
- Works in local-only mode (localStorage) and syncs across devices when
  signed in, like budgets and categories.
- Thai and English text; usable on phone and tablet; keyboard and screen
  reader accessible, like the rest of the app.

## Non-goals

- Reminders before the due date, push notifications, or email.
- Schedules like "last Friday of the month" or "the 15th and the 30th".
  (Two items cover the second case.)
- Changing an item's amount does not change transactions already recorded.

## Anti-goals (a failure even if it works)

- The same occurrence recorded twice (two devices, double tap, re-sync).
- A transaction the user deleted coming back, or a skipped card returning.
- An automatic item silently adding a wrong amount: automatic is only
  possible for fixed amounts, and every automatic transaction is an
  ordinary transaction the user can edit or delete.

## Approaches

1. **Item list + deterministic transaction ids (chosen).** Each item keeps
   its own record of which dates are dealt with. A recorded occurrence gets
   the transaction id `rec-<itemId>-<YYYY-MM-DD>`, so two devices recording
   the same occurrence write the same row (transactions are upserted by id)
   instead of two. Fits the existing sync, which already upserts by id.
2. **Server-side job** (Supabase cron / Vercel schedule) that creates the
   transactions. Rejected: does nothing in local-only mode, needs server
   code the app doesn't have today, and cards still need client logic.
3. **Store generated occurrences as their own rows.** Rejected: more state
   to keep in step, with no gain over deriving occurrences from the schedule.

## Design

### Data: a recurring item

```
{
  id:            "r_<uid>",          // client-generated
  name:          "Netflix",          // also the transaction description
  type:          "expense" | "income",
  category:      "Entertainment",
  fixed:         true,
  amount:        419,                // required when fixed; else optional estimate
  auto:          false,              // forced false when fixed is false
  frequency:     "week" | "month" | "year",
  interval:      1,                  // every N units, 1–12 (weeks: 1–52)
  startDate:     "2026-12-05",       // first occurrence; local day
  endDate:       null | "2030-11-05",// last possible occurrence, inclusive
  handledThrough:"2026-11-05" | null,// every occurrence <= this is dealt with
  doneDates:     ["2026-12-05"],     // dealt with out of order, > handledThrough
  updatedAt:     ISO string
}
```

### Occurrence dates (pure function, unit-tested)

From `startDate`, step k = 0, 1, 2…:
- week: start + 7·N·k days.
- month: start month + N·k, on the start's day of month; when that month is
  shorter, the last day of the month (31 Jan → 28/29 Feb → 31 Mar).
  Always computed from the start, never from the previous result, so the
  day does not drift.
- year: same rule with 12·N months (29 Feb → 28 Feb in other years).

Stop after `endDate`. All dates are local calendar days (`YYYY-MM-DD`),
the same convention as `tx_date`.

### What is due

An occurrence `d` is **pending** when `d <= today`, `d > handledThrough`,
`d` is not in `doneDates`, and no transaction with id
`rec-<id>-<d>` exists locally. That last check means a transaction already
synced from another device counts as handled even before the item's own
record catches up.

Resolving an occurrence (record, skip, or automatic add) puts it in
`doneDates`; then `handledThrough` advances over every consecutive done
date and those are removed from `doneDates`, keeping the list short.

A new item's `handledThrough` is the day before its start date. An item
created with a start date in the past therefore catches up from that date;
the form shows how many past occurrences that will create (my call: let the
user backfill rather than silently skip).

Deleting a recorded transaction does not bring its card back: the
occurrence is already in `handledThrough`/`doneDates`.

### When it runs

On app start, after each sync pull, and when the page becomes visible
again (covers a phone left open past midnight). One run:
1. Add every pending occurrence of automatic items as a transaction
   (date = occurrence day, no time, description = item name), mark done.
2. Collect pending occurrences of the other items as cards, oldest first.

### Editing an item

- Amount, name, category, auto, fixed, end date: take effect for future
  occurrences and for cards not yet recorded.
- Schedule (frequency, interval, start date): occurrences on or before
  today keep their handled state; my call: changing the schedule sets
  `handledThrough` to today so the new schedule does not backfill.
- Turning automatic on: pending cards of that item are recorded
  immediately (they are fixed-amount and the user just asked for that).
- Deleting an item: removes it and its cards; recorded transactions stay.

### UI

- **Settings tab → "Recurring" section:** list of items (name, amount or
  "varies", schedule in words such as "every month on the 5th", next due
  date), "Add recurring item" button. Add/edit uses the same dialog style
  as the edit-transaction dialog (sheet on phones).
- Form fields: name; expense/income; category; schedule (every [N]
  [weeks|months|years], start date, optional end date); "Fixed amount" tick
  + amount; "Record automatically" tick, disabled with a hint unless fixed.
- **Dashboard → "Due" card** at the top when anything is pending: one row
  per occurrence (name, due date, amount or input, Record, Skip). Hidden
  when empty. Recording shows the same toast as adding a transaction.

### Sync and storage

- Local key `smart-expense-tracker:recurring:<username>`, JSON list.
- New Supabase table `smart_expense_tracker_recurring`: one row per item
  (`id text` primary key, `user_id`, the fields above, `done_dates text[]`,
  `updated_at` with the same touch trigger as the other tables), RLS
  policies like the others. The user runs this SQL in the SQL Editor (the
  migration tool is not allowed to run it); the PR includes it in
  `schema.sql` and the description.
- Sync follows categories: push on save, queue offline, remote replaces
  local on pull; the change marker includes the new table.
- Conflict: last write wins per item. Losing a skip in a conflict shows the
  card again; losing a record cannot duplicate the transaction (same id).

## Constraints

- Vanilla ES5, no new dependencies; pure logic in a new module
  (`recurring.js`, browser + Node) with `node --test` tests, like
  `txedit.js`. UI in `app.js`, text in `i18n.js`.
- Must not break existing transactions, sync, or older clients (older
  clients ignore the new table and the `rec-` ids are ordinary ids).
- Mobile and tablet first; one branch and one PR.

## Left to the builder

Exact copy, the schedule-in-words wording, list ordering (by next due
date), and visual details within the existing design tokens.
