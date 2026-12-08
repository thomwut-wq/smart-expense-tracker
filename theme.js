/*
 * Theme manager for the Smart Expense Tracker.
 *
 * Provides a set of preset color themes. The active theme is applied
 * through CSS variables (--accent-*, --accent2-*, --canvas, as RGB
 * channels for the Tailwind token colours) and the header gradient; it
 * never changes tailwind.config (see apply()). The choice is persisted in
 * LocalStorage. This file loads in <head> and applies the stored theme
 * straight away, before the body paints.
 *
 * Usage:
 *   Theme.set("emerald");      // switch theme
 *   Theme.get();               // current theme id
 *   Theme.setMode("dark");     // "auto" (follow the system), "light" or "dark"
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
  var MODE_KEY = "smart-expense-tracker:mode";
  var MODES = { auto: true, light: true, dark: true };
  // Dark --canvas and --surface (tokens.css html.dark): the address bar
  // colour, and the ground dark accent tints are mixed over.
  var DARK_CANVAS = "#0b1220";
  var DARK_SURFACE = "#111a2e";

  // Each theme defines an accent palette (50–800), a partner hue for
  // two-colour gradients, and the header gradient. fg is the shade used for
  // accent text and solid the shade under white button text: the lightest
  // of 600/700/800 that reaches 4.5:1 (contrast.test.js checks them).
  var THEMES = {
    indigo: {
      label: "Indigo",
      labelTh: "คราม",
      colors: {
        50: "#eef2ff", 100: "#e0e7ff", 300: "#a5b4fc", 400: "#818cf8",
        500: "#6366f1", 600: "#4f46e5", 700: "#4338ca", 800: "#3730a3"
      },
      // Partner hue (violet) for two-colour gradients.
      partner: { 50: "#f5f3ff", 500: "#8b5cf6", 600: "#7c3aed", 700: "#6d28d9", solid: 600 },
      fg: 600,
      solid: 600,
      gradient: ["#4f46e5", "#6366f1"]
    },
    emerald: {
      label: "Emerald",
      labelTh: "เขียวมรกต",
      colors: {
        50: "#ecfdf5", 100: "#d1fae5", 300: "#6ee7b7", 400: "#34d399",
        500: "#10b981", 600: "#059669", 700: "#047857", 800: "#065f46"
      },
      // Partner hue (teal) for two-colour gradients.
      partner: { 50: "#f0fdfa", 500: "#14b8a6", 600: "#0d9488", 700: "#0f766e", solid: 700 },
      fg: 700,
      solid: 700,
      gradient: ["#059669", "#10b981"]
    },
    rose: {
      label: "Rose",
      labelTh: "กุหลาบ",
      colors: {
        50: "#fff1f2", 100: "#ffe4e6", 300: "#fda4af", 400: "#fb7185",
        500: "#f43f5e", 600: "#e11d48", 700: "#be123c", 800: "#9f1239"
      },
      // Partner hue (pink) for two-colour gradients.
      partner: { 50: "#fdf2f8", 500: "#ec4899", 600: "#db2777", 700: "#be185d", solid: 600 },
      fg: 700,
      solid: 600,
      gradient: ["#e11d48", "#f43f5e"]
    },
    amber: {
      label: "Amber",
      labelTh: "อำพัน",
      colors: {
        50: "#fffbeb", 100: "#fef3c7", 300: "#fcd34d", 400: "#fbbf24",
        500: "#f59e0b", 600: "#d97706", 700: "#b45309", 800: "#92400e"
      },
      // Partner hue (orange) for two-colour gradients.
      partner: { 50: "#fff7ed", 500: "#f97316", 600: "#ea580c", 700: "#c2410c", solid: 700 },
      fg: 700,
      solid: 700,
      gradient: ["#d97706", "#f59e0b"]
    },
    sky: {
      label: "Sky",
      labelTh: "ฟ้า",
      colors: {
        50: "#f0f9ff", 100: "#e0f2fe", 300: "#7dd3fc", 400: "#38bdf8",
        500: "#0ea5e9", 600: "#0284c7", 700: "#0369a1", 800: "#075985"
      },
      // Partner hue (cyan) for two-colour gradients.
      partner: { 50: "#ecfeff", 500: "#06b6d4", 600: "#0891b2", 700: "#0e7490", solid: 700 },
      fg: 700,
      solid: 700,
      gradient: ["#0284c7", "#0ea5e9"]
    },
    violet: {
      label: "Violet",
      labelTh: "ม่วง",
      colors: {
        50: "#f5f3ff", 100: "#ede9fe", 300: "#c4b5fd", 400: "#a78bfa",
        500: "#8b5cf6", 600: "#7c3aed", 700: "#6d28d9", 800: "#5b21b6"
      },
      // Partner hue (purple) for two-colour gradients.
      partner: { 50: "#faf5ff", 500: "#a855f7", 600: "#9333ea", 700: "#7e22ce", solid: 600 },
      fg: 600,
      solid: 600,
      gradient: ["#7c3aed", "#a855f7", "#d946ef"]
    },
    teal: {
      label: "Teal",
      labelTh: "เทอร์คอย",
      colors: {
        50: "#f0fdfa", 100: "#ccfbf1", 300: "#5eead4", 400: "#2dd4bf",
        500: "#14b8a6", 600: "#0d9488", 700: "#0f766e", 800: "#115e59"
      },
      // Partner hue (cyan) for two-colour gradients.
      partner: { 50: "#ecfeff", 500: "#06b6d4", 600: "#0891b2", 700: "#0e7490", solid: 700 },
      fg: 700,
      solid: 700,
      gradient: ["#0d9488", "#14b8a6"]
    },
    slate: {
      label: "Slate",
      labelTh: "เทา",
      colors: {
        50: "#f8fafc", 100: "#f1f5f9", 300: "#cbd5e1", 400: "#94a3b8",
        500: "#64748b", 600: "#475569", 700: "#334155", 800: "#1e293b"
      },
      // Partner hue (gray) for two-colour gradients.
      partner: { 50: "#f9fafb", 500: "#6b7280", 600: "#4b5563", 700: "#374151", solid: 600 },
      fg: 600,
      solid: 600,
      gradient: ["#475569", "#64748b"]
    }
  };

  var current = "violet";
  var mode = "auto";
  var systemQuery = null;

  function detectTheme() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved && THEMES[saved]) return saved;
    } catch (e) { /* ignore */ }
    return "violet";
  }

  // "#7c3aed" -> "124 58 237", the form Tailwind's rgb(var(--x) / a) needs.
  function hexToChannels(hex) {
    var n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + " " + ((n >> 8) & 255) + " " + (n & 255);
  }

  // Mix a hex colour over another at the given alpha, as channels.
  function mix(hex, ground, alpha) {
    var g = hexToChannels(ground).split(" ");
    return hexToChannels(hex).split(" ").map(function (c, i) {
      return Math.round(Number(g[i]) + (Number(c) - Number(g[i])) * alpha);
    }).join(" ");
  }
  function overWhite(hex, alpha) { return mix(hex, "#ffffff", alpha); }

  // WCAG contrast ratio between two hex colours (1 to 21).
  function luminance(hex) {
    var c = hexToChannels(hex).split(" ").map(function (v) {
      v = Number(v) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // "light" or "dark" for a stored setting: Light and Dark win, anything
  // else (Auto, nothing stored, junk) follows the system.
  function resolveMode(stored, systemDark) {
    if (stored === "dark" || stored === "light") return stored;
    return systemDark ? "dark" : "light";
  }

  function detectMode() {
    try {
      var saved = localStorage.getItem(MODE_KEY);
      if (saved && MODES[saved]) return saved;
    } catch (e) { /* ignore */ }
    return "auto";
  }

  function getMode() { return mode; }

  function setMode(m) {
    if (!MODES[m]) m = "auto";
    mode = m;
    try { localStorage.setItem(MODE_KEY, m); } catch (e) { /* ignore */ }
    apply();
  }

  function isDark() {
    return resolveMode(mode, !!(systemQuery && systemQuery.matches)) === "dark";
  }

  // The theme's accent variables (name -> RGB channels) for light or dark.
  // Dark lightens the text shades and turns the pale tints into the 500
  // shade at low alpha over the dark surface; buttons keep their shade.
  function accentTokens(id, dark) {
    var theme = THEMES[id] || THEMES.violet;
    var c = theme.colors, p = theme.partner, out = {}, k;
    for (k in c) out["accent-" + k] = hexToChannels(c[k]);
    for (k in p) if (k !== "solid") out["accent2-" + k] = hexToChannels(p[k]);
    out["accent-fg"] = hexToChannels(c[theme.fg]);
    out["accent-solid"] = hexToChannels(c[theme.solid]);
    out["accent2-solid"] = hexToChannels(p[p.solid]);
    out.canvas = overWhite(c[50], 0.3);
    if (dark) {
      out["accent-50"] = mix(c[500], DARK_SURFACE, 0.12);
      out["accent-100"] = mix(c[500], DARK_SURFACE, 0.22);
      out["accent-600"] = hexToChannels(c[400]);
      out["accent-700"] = hexToChannels(c[300]);
      out["accent-800"] = hexToChannels(c[300]);
      out["accent-fg"] = hexToChannels(contrast(c[400], DARK_SURFACE) >= 4.5 ? c[400] : c[300]);
      out["accent2-50"] = mix(p[500], DARK_SURFACE, 0.12);
      out.canvas = hexToChannels(DARK_CANVAS);
    }
    return out;
  }

  function get() { return current; }

  function set(id) {
    if (!THEMES[id]) id = "violet";
    current = id;
    try { localStorage.setItem(STORAGE_KEY, id); } catch (e) { /* ignore */ }
    apply();
  }

  // Apply the current theme and mode: the dark class, CSS variables and the
  // header gradient.
  function apply() {
    var theme = THEMES[current];
    if (!theme) return;
    var c = theme.colors;
    var dark = isDark();

    // html.dark switches the token values in tokens.css; color-scheme makes
    // native controls (date pickers, selects, scrollbars) match.
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";

    // Token channels read by the Tailwind colours accent-*, accent2-* and
    // canvas (see tokens.css and the config in index.html).
    var root = document.documentElement;
    var vars = accentTokens(current, dark);
    for (var name in vars) root.style.setProperty("--" + name, vars[name]);

    // Do not write tailwind.config here. The Tailwind Play CDN rebuilds all
    // CSS on every config change, and doing that while the app renders its
    // first rows let a partial rebuild replace the stylesheet: returning
    // users with data got an unstyled page. The colours above reach the page
    // through the CSS variables.

    // Update theme-color meta tag for PWA.
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? DARK_CANVAS : c[600]);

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
  mode = detectMode();
  if (typeof matchMedia === "function") {
    systemQuery = matchMedia("(prefers-color-scheme: dark)");
    // Auto follows the system live, e.g. when a phone switches at sunset.
    var onSystemChange = function () { if (mode === "auto") apply(); };
    if (systemQuery.addEventListener) systemQuery.addEventListener("change", onSystemChange);
    else if (systemQuery.addListener) systemQuery.addListener(onSystemChange);
  }
  if (typeof document !== "undefined") apply();

  return {
    hexToChannels: hexToChannels,
    overWhite: overWhite,
    accentTokens: accentTokens,
    contrast: contrast,
    get: get,
    set: set,
    resolveMode: resolveMode,
    getMode: getMode,
    setMode: setMode,
    isDark: isDark,
    apply: apply,
    getThemes: getThemes,
    THEMES: THEMES
  };
});
