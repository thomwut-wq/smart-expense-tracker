/*
 * Theme manager for the Smart Expense Tracker.
 *
 * Provides a set of preset color themes. The active theme overrides the
 * Tailwind "brand" color palette at runtime by updating tailwind.config
 * and injecting CSS variables. The choice is persisted in LocalStorage.
 *
 * Usage:
 *   Theme.set("emerald");      // switch theme
 *   Theme.get();               // current theme id
 *   Theme.applyToTailwind();   // update tailwind.config + refresh
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Theme = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STORAGE_KEY = "smart-expense-tracker:theme";

  // Each theme defines a full brand palette (50–700) + a gradient pair
  // used in the header.
  var THEMES = {
    indigo: {
      label: "Indigo",
      labelTh: "คราม",
      colors: { 50: "#eef2ff", 100: "#e0e7ff", 500: "#6366f1", 600: "#4f46e5", 700: "#4338ca" },
      gradient: ["#4f46e5", "#6366f1"]
    },
    emerald: {
      label: "Emerald",
      labelTh: "เขียวมรกต",
      colors: { 50: "#ecfdf5", 100: "#d1fae5", 500: "#10b981", 600: "#059669", 700: "#047857" },
      gradient: ["#059669", "#10b981"]
    },
    rose: {
      label: "Rose",
      labelTh: "กุหลาบ",
      colors: { 50: "#fff1f2", 100: "#ffe4e6", 500: "#f43f5e", 600: "#e11d48", 700: "#be123c" },
      gradient: ["#e11d48", "#f43f5e"]
    },
    amber: {
      label: "Amber",
      labelTh: "อำพัน",
      colors: { 50: "#fffbeb", 100: "#fef3c7", 500: "#f59e0b", 600: "#d97706", 700: "#b45309" },
      gradient: ["#d97706", "#f59e0b"]
    },
    sky: {
      label: "Sky",
      labelTh: "ฟ้า",
      colors: { 50: "#f0f9ff", 100: "#e0f2fe", 500: "#0ea5e9", 600: "#0284c7", 700: "#0369a1" },
      gradient: ["#0284c7", "#0ea5e9"]
    },
    violet: {
      label: "Violet",
      labelTh: "ม่วง",
      colors: { 50: "#f5f3ff", 100: "#ede9fe", 500: "#8b5cf6", 600: "#7c3aed", 700: "#6d28d9" },
      gradient: ["#7c3aed", "#a855f7", "#d946ef"]
    },
    teal: {
      label: "Teal",
      labelTh: "เทอร์คอย",
      colors: { 50: "#f0fdfa", 100: "#ccfbf1", 500: "#14b8a6", 600: "#0d9488", 700: "#0f766e" },
      gradient: ["#0d9488", "#14b8a6"]
    },
    slate: {
      label: "Slate",
      labelTh: "เทา",
      colors: { 50: "#f8fafc", 100: "#f1f5f9", 500: "#64748b", 600: "#475569", 700: "#334155" },
      gradient: ["#475569", "#64748b"]
    }
  };

  var current = "violet";

  function detectTheme() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved && THEMES[saved]) return saved;
    } catch (e) { /* ignore */ }
    return "violet";
  }

  function get() { return current; }

  function set(id) {
    if (!THEMES[id]) id = "violet";
    current = id;
    try { localStorage.setItem(STORAGE_KEY, id); } catch (e) { /* ignore */ }
    apply();
  }

  // Apply the current theme: update CSS variables + Tailwind config.
  function apply() {
    var theme = THEMES[current];
    if (!theme) return;
    var c = theme.colors;

    // CSS variables (used by inline styles + the header gradient).
    var root = document.documentElement;
    root.style.setProperty("--brand-50", c[50]);
    root.style.setProperty("--brand-100", c[100]);
    root.style.setProperty("--brand-500", c[500]);
    root.style.setProperty("--brand-600", c[600]);
    root.style.setProperty("--brand-700", c[700]);
    root.style.setProperty("--brand-grad-from", theme.gradient[0]);
    root.style.setProperty("--brand-grad-mid", theme.gradient[1]);
    root.style.setProperty("--brand-grad-to", theme.gradient[2] || theme.gradient[1]);

    // Update Tailwind config if available (CDP runtime).
    if (typeof tailwind !== "undefined" && tailwind.config) {
      tailwind.config.theme.extend.colors.brand = {
        50: c[50], 100: c[100], 500: c[500], 600: c[600], 700: c[700]
      };
      // Trigger Tailwind to rebuild styles.
      if (typeof tailwind.reload !== "undefined") {
        tailwind.reload();
      }
    }

    // Update theme-color meta tag for PWA.
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", c[600]);

    // Update header gradient via inline style (more reliable than Tailwind
    // rebuild for gradient classes).
    var header = document.querySelector("header");
    if (header) {
      var grad = theme.gradient;
      header.style.background = grad.length > 2
        ? "linear-gradient(to right, " + grad[0] + ", " + grad[1] + ", " + grad[2] + ")"
        : "linear-gradient(to right, " + grad[0] + ", " + grad[1] + ")";
    }
  }

  function getThemes() { return THEMES; }

  current = detectTheme();

  return {
    get: get,
    set: set,
    apply: apply,
    getThemes: getThemes,
    THEMES: THEMES
  };
});
