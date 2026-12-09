/*
 * CSV export and parsing for the Smart Expense Tracker.
 *
 * The export is shaped for Excel: a UTF-8 byte-order mark (without it
 * Excel reads the file as the local code page and Thai turns into
 * gibberish), CRLF line ends, and text cells that would start a formula
 * (= + - @, tab, CR) prefixed with an apostrophe so Excel shows them as
 * text instead of running them. unguard() undoes that prefix on import.
 *
 * Works in the browser (window.Csv) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Csv = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var BOM = "﻿";
  var HEADER = ["id", "date", "type", "amount", "category", "description"];
  var FORMULA_START = /^[=+\-@\t\r]/;

  // Text that Excel would read as a formula gets a leading apostrophe.
  function guard(value) {
    if (typeof value === "number") return String(value);
    var s = String(value == null ? "" : value);
    return FORMULA_START.test(s) ? "'" + s : s;
  }

  function unguard(value) {
    var s = String(value == null ? "" : value);
    return s.charAt(0) === "'" && FORMULA_START.test(s.slice(1)) ? s.slice(1) : s;
  }

  function escapeCell(value) {
    var s = guard(value);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(transactions) {
    var lines = [HEADER.join(",")];
    (transactions || []).forEach(function (t) {
      lines.push([
        t.id, t.date, t.type, Number(t.amount) || 0, t.category, t.description
      ].map(escapeCell).join(","));
    });
    return BOM + lines.join("\r\n");
  }

  // Handles quoted fields, doubled quotes, CRLF and a leading BOM.
  function parseCSV(text) {
    text = String(text || "");
    if (text.charAt(0) === BOM) text = text.slice(1);
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field); field = "";
      } else if (ch === "\n") {
        row.push(field); rows.push(row); row = []; field = "";
      } else if (ch !== "\r") {
        field += ch;
      }
    }
    if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
  }

  return { toCSV: toCSV, parseCSV: parseCSV, unguard: unguard };
});
