# Edit Transaction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tap a row in Transaction History to edit or delete that transaction in a dialog that works on phone, tablet and desktop.

**Architecture:** Pure edit logic (date conversion, applying an edit, validation) lives in a new UMD module `txedit.js`, tested in Node like `parser.js`. `app.js` wires a native `<dialog>` to it and persists through the existing `save()`; `Sync.saveTransactions` already pushes changed rows, so `sync.js` is untouched.

**Tech Stack:** Vanilla JS (ES5 style, matching the codebase), Tailwind CDN, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-edit-transaction-design.md`

## Global Constraints

- No new dependencies; no build step. ES5 syntax in browser files (`var`, `function`), like the rest of `app.js`.
- Every new UI string exists in both `en` and `th` in `i18n.js`.
- Phone: bottom sheet, full width. `sm` and up: centred, max width ~28rem.
- Amount input uses `inputmode="decimal"`.
- The stored time of day is kept when the date is not changed.
- `sync.js` does not change.

## Review Focus

1. **Time zone at day edges:** a row stored as `2026-06-25T20:00:00.000Z` shows as `2026-06-26` in Bangkok (UTC+7), and saving without touching the date keeps the exact ISO string. Tested in Task 1.
2. **Save with nothing changed:** returns an object deep-equal to the original, so the sync diff pushes nothing. Tested in Task 1.
3. **Bad amount** (`""`, `"0"`, `"-5"`, `"abc"`): Save is refused and focus returns to the amount; the row is untouched. Tested in Task 1 (`applyEdit` returns `null`).
4. **Category that no longer exists** (a custom category deleted after the row was saved): the dialog still shows it instead of silently switching to the first option. Covered in Task 2, step 4.
5. **Row removed while the dialog is open** (deleted on another device and pulled, or idle logout): Save does nothing harmful, and the dialog closes on sign-out. Covered in Task 2, step 4.

---

### Task 1: `txedit.js` — pure edit logic

**Files:**
- Create: `txedit.js` (UMD wrapper copied from `parser.js:1-15`, global name `TxEdit`)
- Test: `txedit.test.js`

**Interfaces:**
- Produces:
  - `TxEdit.toDateInputValue(iso: string) -> string`: the local `YYYY-MM-DD` of `iso`, or `""` if `iso` is invalid.
  - `TxEdit.applyEdit(tx: object, fields: {type, amount, date, category, description}) -> object | null`. `fields.amount` is the raw input string and `fields.date` is a `YYYY-MM-DD` string. It returns a new object (never mutates `tx`) with the same `id`, or `null` when the amount is not a finite number > 0.
    - If `fields.date === toDateInputValue(tx.date)`, keep `tx.date` exactly.
    - Otherwise use `new Date(fields.date + "T12:00:00").toISOString()`, as the Add form does (`app.js:1217`).
    - An empty `fields.date` keeps `tx.date`.
    - `amount` is stored as a Number, and `description` is trimmed.
    - Extra keys on `tx` (anything not listed above) are kept.

- [ ] **Step 1: Write failing tests in `txedit.test.js`.** Set `process.env.TZ = "Asia/Bangkok"` before requiring the module. Tests:
  - `toDateInputValue("2026-06-25T20:00:00.000Z") === "2026-06-26"`; `toDateInputValue("nope") === ""`
  - Unchanged edit (fields built from the tx itself, amount as `"150"`) deep-equals the original tx `{id:"a1", type:"expense", amount:150, category:"Food", description:"Lunch", date:"2026-06-25T20:00:00.000Z"}`.
  - Changing the amount to `"1250.5"` → `1250.5`, and the `id` and `date` are kept. The input is `type=number`, so it never contains commas.
  - Changing the date to `"2026-07-01"` → `date === new Date("2026-07-01T12:00:00").toISOString()`.
  - `""`, `"0"`, `"-5"` and `"abc"` each → `null`.
  - The original object is not mutated (`Object.freeze` the input).
  - Description `"  Rent  "` → `"Rent"`.
- [ ] **Step 2:** Run `node --test txedit.test.js`. Expected: FAIL (cannot find module).
- [ ] **Step 3:** Implement `txedit.js` per the Interfaces block.
- [ ] **Step 4:** Run `npm test`. Expected: all pass (40 existing + new).
- [ ] **Step 5:** Commit `txedit.js txedit.test.js` with "Add TxEdit helpers for editing a transaction".

### Task 2: Edit dialog wired into the app

**Files:**
- Modify: `index.html`:
  - Add the `<dialog id="txDialog">` before the `<script>` tags (~line 578).
  - Add `<script src="txedit.js"></script>` after `parser.js` (line 581).
- Modify: `app.js`:
  - `deleteTransaction` area (~227): add `updateTransaction`.
  - `renderTable` (1031-1098): make rows tappable and remove the Delete button.
  - `bindEvents` (~1196): add the dialog handlers.
  - `handleSignout` and `showAuthScreen`: close the dialog.
- Modify: `i18n.js`: new keys in `en` (~line 100) and `th` (~line 250).
- Modify: `sw.js`: add `"./txedit.js"` to `SHELL` and bump `CACHE` to `smart-expense-tracker-v3`.
- Test: `app.test.js` (static checks; the app has no DOM tests).

**Interfaces:**
- Consumes: `TxEdit.toDateInputValue`, `TxEdit.applyEdit` (Task 1).
- Produces (inside the `app.js` IIFE):
  - `updateTransaction(id: string, fields: object) -> "ok" | "invalid" | "missing"`
  - `openTxDialog(id: string) -> void`
  - `closeTxDialog() -> void`

- [ ] **Step 1: Failing static tests in `app.test.js`:**
  - `index.html` loads `txedit.js` before `app.js`.
  - `sw.js` `SHELL` contains `"./txedit.js"`.
  - With `i18n.js` required in Node, for each key in `["editTransaction", "deleteTransaction", "confirmDeleteTx", "editRowHint"]`, `t(key)` differs from the key in both `en` and `th` (switch with `setLang`; `document` is undefined, so it is safe).
  - The `renderTable` source no longer contains `delete-btn`.
- [ ] **Step 2:** Run `npm test`. Expected: the 4 new tests FAIL.
- [ ] **Step 3: i18n keys** (en / th):
  - `editTransaction`: "Edit transaction" / "แก้ไขรายการ"
  - `deleteTransaction`: "Delete transaction" / "ลบรายการ"
  - `confirmDeleteTx`: "Delete this transaction?" / "ลบรายการนี้?"
  - `editRowHint`: "Edit {desc}" / "แก้ไข {desc}" (the row's aria-label)
- [ ] **Step 4: Dialog markup and logic.**
  - **Markup:** `<dialog id="txDialog">` containing a `<form id="txEditForm">` with:
    - `eType` (select: expense/income)
    - `eAmount` (`type="number" step="0.01" min="0" inputmode="decimal" required`)
    - `eDate` (`type="date"`)
    - `eCategory` (select)
    - `eDescription`
    - Buttons: Save (`submit`, `data-i18n="saveChanges"`), Cancel (`data-i18n="cancel"`), Delete (`data-i18n="deleteTransaction"`, rose text, separated from Save), and a ✕ close button with an aria-label.
  - **Styling:**
    - Phone: `m-0 mt-auto w-full max-w-none rounded-t-3xl`.
    - `sm:` and up: `sm:m-auto sm:max-w-md sm:rounded-3xl`.
    - `::backdrop` at `rgba(15,23,42,.45)`.
    - Respect `prefers-reduced-motion` if you add an open animation.
  - **Rows in `renderTable`:** `data-id`, `tabindex="0"`, `role="button"`, `aria-label=t("editRowHint",{desc})`, and `cursor-pointer`. Click, Enter or Space calls `openTxDialog`. Use one delegated listener on `txBody`, bound once in `bindEvents`, not per render.
  - **`openTxDialog`:**
    - Fill the fields; the date comes from `TxEdit.toDateInputValue`.
    - Fill `eCategory` from the same list as `fCategory`. If `tx.category` is missing from it, append an option for it (Review Focus 4).
    - Store the id on the dialog, call `showModal()`, and focus `eAmount`.
  - **Submit:** call `updateTransaction`.
    - `"invalid"`: focus `eAmount` and keep the dialog open.
    - `"missing"`: close the dialog and `render()`.
    - `"ok"`: close the dialog.
  - **Delete:** `window.confirm(t("confirmDeleteTx"))`, then the existing `deleteTransaction(id)`, then close.
  - **Closing:** a click on the dialog element itself (the backdrop) closes it; Esc is native. `handleSignout` and `showAuthScreen` call `closeTxDialog()` (Review Focus 5).
  - **`updateTransaction`:** find the row by id, then call `TxEdit.applyEdit`. On success, replace the row in `state.transactions` at the same index, then `save()` and `render()`.
- [ ] **Step 5:** Run `npm test`. Expected: all pass.
- [ ] **Step 6: Browser check** with `npm start` on `localhost:3000` (local mode), using a test account created for this check. At 390×844 and at 1280×800, in both languages:
  - Tapping a row opens the dialog: a bottom sheet on the phone size, centred on desktop.
  - Editing the amount and saving updates the row and the summary cards.
  - An empty amount is refused.
  - Esc, the backdrop and Cancel close the dialog without changes.
  - Delete removes the row.
  - The keyboard path works: Tab to a row, Enter, edit, Enter.
  - Screenshots if the extension allows; otherwise DOM checks.
- [ ] **Step 7:** Commit with "Edit a transaction by tapping its row".
