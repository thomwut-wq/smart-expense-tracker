# Edit transaction — design

Date: 2026-12-08 · Status: approved

## Why
Transactions can only be added or deleted. Fixing a typo in the amount,
category or date means deleting the row and typing it again. The fix has to
work on phones and tablets as well as desktop.

## Goals
- Change any field of an existing transaction: type, amount, date, category,
  description.
- Comfortable on a phone (thumb reach, numeric keyboard, no hunting for a
  button in a sideways-scrolling table) and on tablet/desktop.
- Edits sync to Supabase like any other write.

## Non-goals
- Bulk edit, undo after delete, editing from the dashboard.

## Approaches
- **A. Reuse the Add Transaction form.** Least code, matches category
  editing, but on a phone the page jumps to the form and the user loses
  their place in the list.
- **B. Edit dialog (picked).** Tap a row, a dialog opens: a bottom sheet on
  phones, a centred dialog from `sm` up. Keeps the list position.
- **C. Inline edit in the row.** Five inputs do not fit a phone-width row.

The user picked B because the app must work on phones and tablets.

## Design
- **Open:** tapping anywhere on a row in Transaction History opens the
  dialog for that transaction. The description cell holds a real `<button>`
  ("Edit {description}"), which is the keyboard and screen-reader way in.
  Rows stay plain table rows: `role="button"` on a `<tr>` would hide its
  cells (date, category, amount) from screen readers.
- **Focus:** when the dialog closes (Save, Cancel, Esc, backdrop, Delete),
  focus returns to that row's edit button, or to the row now in its place
  if it was deleted.
- **Backdrop:** closes only when the press both starts and ends on the
  backdrop, so a text selection dragged out of an input keeps the edits.
- **Dialog:** native `<dialog>` with `showModal()`, which gives Esc to close,
  a backdrop, and focus kept inside. Clicking the backdrop closes it.
  - Phone: pinned to the bottom, full width, rounded top corners.
  - `sm` and up: centred, max width ~28rem.
- **Fields:** the same five as the Add form, prefilled. Amount uses
  `inputmode="decimal"`. The date shows the transaction's local date.
- **Actions:** Save (validates amount > 0, like Add), Cancel, Delete
  transaction (confirms first).
- **Table:** the per-row Delete button moves into the dialog, so the table is
  narrower on phones.
- **Data:** `updateTransaction(id, fields)` replaces the row in
  `state.transactions` (keeps `id`), then `save()` and `render()`. The time
  of day in the stored date is kept when the date is unchanged.
  `Sync.saveTransactions` already diffs rows and upserts changed ones, so
  `sync.js` does not change.
- **i18n:** every new string is in both English and Thai, and the
  hard-coded English "Delete" label is fixed along the way.

## Left to the builder
Exact styling, within the existing look (rounded-3xl cards, violet accents).
