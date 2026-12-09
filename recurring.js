/*
 * Recurring transactions for the Smart Expense Tracker.
 *
 * Pure functions, no DOM. An item describes a schedule (every N weeks,
 * months or years from a start date, until an optional end date) and
 * remembers which occurrences are dealt with: every date up to
 * handledThrough, plus doneDates for those dealt with out of order.
 * A recorded occurrence becomes a transaction with the id
 * "rec-<itemId>-<YYYY-MM-DD>", so two devices recording the same one
 * write the same row instead of two.
 *
 * Dates here are local calendar days ("YYYY-MM-DD"); the math is done in
 * UTC so it never depends on the device's time zone.
 *
 * Works in the browser (window.Recurring) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Recurring = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY = 86400000;
  var MAX_STEPS = 10000; // a hard stop: about 190 years of weekly dates
  var FREQUENCIES = { week: 52, month: 12, year: 12 }; // highest interval allowed

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  // "YYYY-MM-DD" -> [y, m (1-12), d], or null when it is not a real day.
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return [y, mo, d];
  }

  function fromUTC(t) {
    var d = new Date(t);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  function addDays(day, n) {
    var p = parseDay(day);
    return fromUTC(Date.UTC(p[0], p[1] - 1, p[2]) + n * DAY);
  }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  // The k-th occurrence, always counted from the start so the day never
  // drifts (31 Jan -> 28 Feb -> 31 Mar).
  function nth(item, k) {
    var p = parseDay(item.startDate);
    var n = item.interval || 1;
    if (item.frequency === "week") {
      return fromUTC(Date.UTC(p[0], p[1] - 1, p[2]) + 7 * n * k * DAY);
    }
    var months = (item.frequency === "year" ? 12 : 1) * n * k;
    var total = p[1] - 1 + months;
    var y = p[0] + Math.floor(total / 12);
    var m = total % 12 + 1;
    return y + "-" + pad2(m) + "-" + pad2(Math.min(p[2], daysInMonth(y, m)));
  }

  // Occurrences d with after < d <= through (after may be null).
  function occurrences(item, after, through) {
    var out = [];
    if (!parseDay(item.startDate)) return out;
    for (var k = 0; k < MAX_STEPS; k++) {
      var d = nth(item, k);
      if (d > through || (item.endDate && d > item.endDate)) break;
      if (!after || d > after) out.push(d);
    }
    return out;
  }

  // The first occurrence after `day`, or null when the schedule has ended.
  function nextAfter(item, day) {
    if (!parseDay(item.startDate)) return null;
    for (var k = 0; k < MAX_STEPS; k++) {
      var d = nth(item, k);
      if (item.endDate && d > item.endDate) return null;
      if (!day || d > day) return d;
    }
    return null;
  }

  function handled(item) {
    return item.handledThrough || addDays(item.startDate, -1);
  }

  function txId(item, date) { return "rec-" + item.id + "-" + date; }

  function isDone(item, date) {
    return (item.doneDates || []).indexOf(date) !== -1;
  }

  // Occurrences due by `today` that nobody has dealt with yet.
  function pending(item, today, txIds) {
    txIds = txIds || {};
    return occurrences(item, handled(item), today).filter(function (d) {
      return !isDone(item, d) && !txIds[txId(item, d)];
    });
  }

  function markDone(item, date) {
    var next = {};
    Object.keys(item).forEach(function (k) { next[k] = item[k]; });
    var done = (item.doneDates || []).slice();
    if (done.indexOf(date) === -1) done.push(date);
    var through = handled(item);
    for (;;) {
      var d = nextAfter(item, through);
      var at = d ? done.indexOf(d) : -1;
      if (at === -1) break;
      through = d;
      done.splice(at, 1);
    }
    next.handledThrough = through;
    next.doneDates = done.filter(function (d) { return d > through; }).sort();
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function localNoonISO(day) {
    var p = parseDay(day);
    return new Date(p[0], p[1] - 1, p[2], 12, 0, 0).toISOString();
  }

  function toTransaction(item, date, amount) {
    return {
      id: txId(item, date),
      type: item.type === "income" ? "income" : "expense",
      amount: Math.abs(Number(amount)) || 0,
      category: item.category || "Other",
      description: item.name || "",
      date: localNoonISO(date)
    };
  }

  function lastAmount(item, transactions) {
    var prefix = "rec-" + item.id + "-";
    var latest = null;
    (transactions || []).forEach(function (t) {
      if (String(t.id).indexOf(prefix) !== 0) return;
      if (!latest || String(t.date) > String(latest.date)) latest = t;
    });
    if (latest) return Number(latest.amount);
    return item.amount == null ? null : Number(item.amount);
  }

  // Add what automatic items owe, collect cards for the rest. Occurrences
  // already recorded (possibly on another device) are marked done, so
  // deleting that transaction later does not bring them back.
  function runDue(items, transactions, today) {
    var ids = {};
    (transactions || []).forEach(function (t) { ids[t.id] = true; });
    var added = [];
    var cards = [];
    var nextItems = (items || []).map(function (item) {
      var current = item;
      occurrences(item, handled(item), today).forEach(function (d) {
        if (!isDone(current, d) && ids[txId(item, d)]) current = markDone(current, d);
      });
      pending(current, today, ids).forEach(function (d) {
        if (current.auto && current.fixed) {
          var tx = toTransaction(current, d, current.amount);
          added.push(tx);
          ids[tx.id] = true;
          current = markDone(current, d);
        } else {
          cards.push({
            itemId: current.id,
            date: d,
            name: current.name,
            type: current.type,
            fixed: !!current.fixed,
            amount: current.fixed ? Number(current.amount) : lastAmount(current, transactions)
          });
        }
      });
      return current;
    });
    cards.sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.name).localeCompare(String(b.name));
    });
    return { items: nextItems, added: added, cards: cards };
  }

  function nextDue(item) {
    var day = handled(item);
    for (var i = 0; i < MAX_STEPS; i++) {
      var d = nextAfter(item, day);
      if (!d || !isDone(item, d)) return d;
      day = d;
    }
    return null;
  }

  function newId() {
    return "r_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // Validate form values into an item; null when something is wrong.
  function normalize(input) {
    input = input || {};
    var name = String(input.name || "").trim();
    var type = input.type === "income" ? "income" : input.type === "expense" ? "expense" : null;
    var frequency = FREQUENCIES[input.frequency] ? input.frequency : null;
    var intervalText = String(input.interval == null ? "" : input.interval).trim();
    var interval = /^\d+$/.test(intervalText) ? parseInt(intervalText, 10) : 0;
    var startDate = String(input.startDate || "");
    var endDate = input.endDate ? String(input.endDate) : null;
    var fixed = !!input.fixed;
    var amountText = String(input.amount == null ? "" : input.amount).replace(/,/g, "").trim();
    var amount = amountText === "" ? null : Number(amountText);

    if (!name || !type || !frequency) return null;
    if (interval < 1 || interval > FREQUENCIES[frequency]) return null;
    if (!parseDay(startDate)) return null;
    if (endDate && (!parseDay(endDate) || endDate < startDate)) return null;
    if (amount !== null && !(isFinite(amount) && amount > 0)) {
      if (fixed) return null;
      amount = null;
    }
    if (fixed && amount === null) return null;

    var isNew = !input.id;
    return {
      id: isNew ? newId() : String(input.id),
      name: name,
      type: type,
      category: String(input.category || "Other"),
      fixed: fixed,
      amount: amount === null ? null : Math.round(amount * 100) / 100,
      auto: fixed && !!input.auto,
      frequency: frequency,
      interval: interval,
      startDate: startDate,
      endDate: endDate,
      handledThrough: isNew ? addDays(startDate, -1) : (input.handledThrough || addDays(startDate, -1)),
      doneDates: isNew ? [] : (input.doneDates || []).slice(),
      updatedAt: new Date().toISOString()
    };
  }

  // A changed schedule starts counting from today instead of backfilling.
  function reschedule(oldItem, newItem, today) {
    var next = {};
    Object.keys(newItem).forEach(function (k) { next[k] = newItem[k]; });
    var changed = oldItem.frequency !== newItem.frequency ||
      oldItem.interval !== newItem.interval || oldItem.startDate !== newItem.startDate;
    next.handledThrough = changed ? today : oldItem.handledThrough;
    next.doneDates = changed ? [] : (oldItem.doneDates || []).slice();
    return next;
  }

  function todayLocal(now) {
    var d = now || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  return {
    normalize: normalize,
    occurrences: occurrences,
    pending: pending,
    markDone: markDone,
    txId: txId,
    toTransaction: toTransaction,
    lastAmount: lastAmount,
    reschedule: reschedule,
    runDue: runDue,
    nextDue: nextDue,
    todayLocal: todayLocal
  };
});
