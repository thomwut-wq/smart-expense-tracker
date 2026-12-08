/*
 * Editing helpers for the Smart Expense Tracker.
 *
 * Pure functions, no DOM: turn a stored transaction into form values and
 * apply the edited form values back. Works in the browser (window.TxEdit)
 * and in Node (module.exports) so it can be unit-tested.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TxEdit = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // The local calendar date (YYYY-MM-DD) of an ISO timestamp, for <input type="date">.
  function toDateInputValue(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  // A new transaction with the edited fields, or null if the amount is not a
  // positive number. The stored timestamp is kept unless the day changed, so
  // saving an untouched form changes nothing (and sync pushes nothing).
  function applyEdit(tx, fields) {
    var raw = String(fields.amount == null ? "" : fields.amount).trim();
    var amount = raw === "" ? NaN : Number(raw);
    if (!isFinite(amount) || amount <= 0) return null;

    var date = tx.date;
    if (fields.date && fields.date !== toDateInputValue(tx.date)) {
      date = new Date(fields.date + "T12:00:00").toISOString();
    }

    var out = {};
    Object.keys(tx).forEach(function (k) { out[k] = tx[k]; });
    out.type = fields.type;
    out.amount = amount;
    out.category = fields.category;
    out.description = String(fields.description || "").trim();
    out.date = date;
    return out;
  }

  // The form's values for a stored transaction.
  function formValues(tx) {
    return {
      type: tx.type,
      amount: String(tx.amount),
      date: toDateInputValue(tx.date),
      category: tx.category,
      description: tx.description || ""
    };
  }

  // Fields to save when the row may have changed on another device while
  // the dialog was open: a field this form left as it was (compared with
  // `original`, the row the dialog opened with) takes the row's current
  // value, so a remote change to it is kept rather than overwritten. Pass
  // the result to applyEdit(current, ...).
  function mergeEdit(original, current, fields) {
    var before = formValues(original), now = formValues(current), out = {};
    Object.keys(fields).forEach(function (k) {
      var untouched = String(fields[k]).trim() === String(before[k]).trim();
      out[k] = untouched && k in now ? now[k] : fields[k];
    });
    return out;
  }

  // Newest first, in place (the list is shown in this order). Rows added
  // with a past date, or edited to a new date, move to where they belong.
  function sortByDateDesc(list) {
    function time(t) { var n = new Date(t.date).getTime(); return isNaN(n) ? 0 : n; }
    return list.sort(function (a, b) { return time(b) - time(a); });
  }

  return { toDateInputValue: toDateInputValue, applyEdit: applyEdit, mergeEdit: mergeEdit, sortByDateDesc: sortByDateDesc };
});
