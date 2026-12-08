# Semantic colours, app-wide themes and dark mode — design

Date: 2026-12-08 · Status: approved

## Why

The user wants a dark mode. Two findings shape how it gets built:

- **The 8 colour themes only recolour the header.** `theme.js` sets `--brand-*` CSS variables and the header gradient. Buttons, the active tab, focus rings, chips and links are hard-coded violet (106 class uses), so choosing "Emerald" leaves a violet app under a green header.
- **About 480 colour class uses (92 distinct colours) are hard-coded** in `index.html` and in markup strings in `app.js`, plus about 20 hex colours in the SVG charts.

Dark mode and complete themes both have to touch the same 480 places. The user chose to do both through one mechanism: **semantic colour tokens backed by CSS variables** (approach C below).

## Goals

1. **Semantic colours.** Every colour in the UI comes from a small set of semantic tokens (surface, ink, line, accent, positive, …), each backed by a CSS variable.
2. **Themes everywhere.** The selected theme recolours every accent: buttons, active tab, focus rings, links and chips, not only the header.
3. **Dark mode** with three settings: **Auto** (the default, follows the OS), **Light** and **Dark**.
   - A control next to the theme picker in the header switches between them. Below `lg` it shows an icon only: ☀️ light, 🌙 dark, 🖥️ auto. The choice is remembered.
4. **No flash.** Returning users who use dark mode never see a white flash on load.
5. **Readable in both modes.** In light and in dark mode, and under every theme, all informational text meets WCAG AA (4.5:1 normal text, 3:1 large text and UI parts). That includes body, muted and accent text, income and expense amounts, and white text on accent buttons. The user chose this over leaving light mode as it is, accepting small light-mode changes.
   - Income stays green and expense stays red; dark mode uses lighter shades of each.
6. **Complete coverage.** Dark mode covers everything: the auth screen, header, tabs, cards, forms, table, budgets, settings, the edit dialog and both charts.
7. **Native controls follow the mode.** Date pickers, selects and scrollbars render dark in dark mode (`color-scheme`).

## Non-goals

- New themes, or changes to the eight themes' hues.
- Per-category colours: the data colours in `CATEGORY_COLORS` stay the same in both modes.
- Redesigning the layout or the pastel look.

## Anti-goals (failure even if it "works")

- **Light mode changes beyond what was agreed in PR 1.** PR 1 has two commits:
  - **Token migration.** With the default Violet theme it must *look the same to the eye*; it does not need to be pixel-identical. Buttons, text, borders and charts must not change. Pastel washes may shift slightly in hue.
  - **Contrast fix**, as a separate commit. The only intended light-mode change is the contrast fix (goal 5).
- **The unstyled-page bug comes back.** Writing `tailwind.config` while the app runs made the Tailwind Play CDN rebuild and drop styles (see `theme.test.js`). Config is set once, statically, before first render. Switching mode or theme only changes CSS variables and a class on `<html>`.
- **Unreadable cases in dark mode:** any white box, or dark-on-dark text, left behind.
- **Hard-coded palette colours creep back in.** A test must stop new hard-coded colours.

## Constraints

- Tailwind Play CDN (v3) with no build step, vanilla ES5 JavaScript, Thai and English UI.
- `theme.test.js` already asserts that `Theme.apply()` / `Theme.set()` never write `tailwind.config`. That must stay true.
- The PWA service worker caches the shell. Any new file goes into `SHELL`, and `CACHE` is bumped.

## Approaches

- **A. Add `dark:` variants to every colour class.** Idiomatic Tailwind, but it touches 480 places plus the JS strings, and every future element must remember `dark:`. It does nothing for themes.
- **B. A dark stylesheet that overrides the existing classes** (`html.dark .bg-white {…}`). The smallest diff, but class names lie (`bg-white` renders dark), it is fragile with specificity, gradients and alpha, and it does nothing for themes.
- **C. Semantic tokens on CSS variables (picked).**
  - The Tailwind config maps semantic names to `rgb(var(--token) / <alpha-value>)`.
  - Markup uses the semantic names.
  - Light values live in `:root`, dark values in `html.dark`, and the theme sets the `--accent-*` variables.
  - One mechanism gives both features, and a test can ban raw palette classes.
  - It costs about as much markup editing as A.

The user picked C.

## Design

### Tokens

Every value is stored as space-separated RGB channels (e.g. `--surface: 255 255 255`) so Tailwind's `/opacity` modifiers keep working.

| Token (Tailwind name) | Role | Light (today's value) | Dark (proposed) |
|---|---|---|---|
| `canvas` | page background | violet-50/30 on white (keep the look) | `#0b1220` |
| `surface` | cards, dialog, table | white | `#111a2e` |
| `sunken` | inputs, toggles, table hover | slate-50 | `#0d1526` |
| `subtle` | chips, neutral pills, dividers | slate-100 | `#1b2540` |
| `line` | borders | slate-200 | `#26324d` |
| `line-strong` | input borders on hover | slate-300 | `#36446a` |
| `ink` | headings, primary text | slate-900 / 800 | slate-100 |
| `ink-soft` | body text | slate-700 / 600 | slate-300 |
| `muted` | labels, secondary text | slate-500 / 400 | slate-400 |
| `faint` | placeholders, hints | slate-300 | slate-500 |
| `accent-{50,100,300,400,500,600,700}` | theme colour | from the theme | derived from the theme (below) |
| `positive-{50,100,400,600,700}` | income, success, on-track | emerald | lighter emerald text on dark tints |
| `negative-{50,100,400,500,600,700}` | expense, delete, over budget | rose | likewise |
| `warning-{50,100,400,600,700}` | near limit | amber | likewise |
| `info-{100,700}` | info chips (sky) | sky | likewise |

**Mapping rule.** When today's shades map onto one token (e.g. slate-900 and slate-800 headings → `ink`), the light value stays the shade that element uses today wherever the difference is visible. The builder may split a token, e.g. `ink` / `ink-strong`, rather than shift a colour in light mode.

**Pastel card washes.** The summary-card gradients (pink-50, teal-50, purple-50/40, …) map to `positive-50`, `negative-50` and `accent-50` washes at the same alpha. In dark mode those tints are low-alpha accent or status colours on `surface`.

### Second hue per theme (user decision)

Today's gradients mix the accent with a neighbouring hue: primary buttons go violet-600 to purple-600, and the logo tile goes violet-500 to purple-600.

To keep Violet looking the same and give other themes matching gradients, each theme gains a **partner ramp**, `accent2-{50,500,600,700}`:

| Theme | Partner |
|---|---|
| violet | purple |
| indigo | violet |
| emerald | teal |
| rose | pink |
| amber | orange |
| sky | cyan |
| teal | cyan |
| slate | gray |

The values are Tailwind palette values, and the theme hues themselves do not change.

Other gradients (builder's calls, recorded here):
- **Status card washes:** `from-emerald-50 to-teal-50` → `positive-50` → `positive-50`. Rose/pink and violet/purple map the same way. Pastel hue shifts are accepted.
- **Auth background:** `accent-100` via `accent2-50` to `warning-50`.
- **Session-warning banner:** `warning-400` → `warning-500`.

### Contrast rules (user decision)

- **Text shades.** Text tokens `ink`, `ink-soft` and `muted` are ≥ 4.5:1 on `surface`, `sunken` and `canvas` in both modes.
  - Light `muted` becomes slate-500 (today slate-400, 2.6:1).
- **`faint` is decoration only.** It covers separators and disabled glyphs and carries no information. Placeholders use `muted`.
- **Status text.** Text in status colours uses the 700 shade in light mode, e.g. income amounts emerald-700 (5.5:1, today emerald-600 at 3.8:1). Fills such as budget bars and dots may stay 500/600, needing ≥ 3:1.
- **Per-theme accent tokens.** Each theme gets two contrast-checked tokens instead of a fixed shade:
  - `accent-fg`: accent text and links on light surfaces. It is the 600 shade if that passes 4.5:1 on white, otherwise 700, otherwise 800.
  - `accent-solid`: the button background under white text. Same rule, starting at 600.
  - Primary-button gradients run `accent-solid` → `accent2` at the equally dark shade.
- **Where the values live.** `THEMES` stores them, and a Node test computes the ratios for all 8 themes and fails if any pair drops below 4.5:1.
- **Order in PR 1.** The contrast check moves into PR 1, as the contrast-fix commit after the token migration.

### Builder's calls recorded from the review

- The slate-800/900 secondary buttons (Add Transaction, Save) map to an `ink`-coloured solid, `bg-ink` with `text-surface`, which inverts naturally in dark mode.
- Budget-bar hex colours in `app.js` map to status tokens.
- **No accent flash.** The pre-paint script also applies the stored theme's accent variables, so an Emerald user never sees violet before `theme.js` runs. The script holds a tiny map of theme → accent-600 and accent-solid channel values, kept in sync with `THEMES` by a test.
- `ring-white` on surfaces becomes `ring-surface`.

### Accent from the theme

- `THEMES` in `theme.js` gains the 300 and 400 shades: Tailwind palette values for each hue.
- `Theme.apply()` writes `--accent-50 … --accent-700` as RGB channels. It replaces `--brand-*`, which nothing in the markup reads.
- **Dark mode accents:**
  - The 50 and 100 tints become the 500 shade at low alpha (`--accent-50` ≈ accent-500 at 12 % over `surface`, precomputed in JS).
  - The 600 and 700 text shades lighten to the 400 and 300 shades, so accent text on dark surfaces passes AA.
  - `Theme.apply()` computes both sets and writes the set for the active mode.
- **The header gradient stays theme-driven in both modes.** White text on the gradient already passes. `bg-white/15` and similar overlays on the header stay literal white: they are on-accent, not surfaces.

### Allowed literal colours

- `text-white` and `bg-white/NN` on accent or gradient backgrounds: header, primary buttons, the auth logo tile.
- The data colours in `CATEGORY_COLORS`.

Everything else uses tokens. A test parses `index.html` and `app.js` and fails on any `(bg|text|border|ring|from|via|to|divide|placeholder|fill|stroke)-(slate|gray|violet|purple|fuchsia|pink|amber|emerald|rose|sky|indigo|teal|orange|green|red|black)-…` class, and on `white` outside the allowlist.

### Charts (SVG built in `app.js`)

- The hex colours for axis text (`#94a3b8`) and grid lines (`#e2e8f0`) are removed.
- SVG presentation attributes cannot read `var()`, so these elements get `class` names (`fill-muted`, `stroke-line`) or a `style="fill: rgb(var(--muted))"`.
- The income and expense series use `positive` and `negative`.

### Dark mode mechanism

- **Mode storage.** The setting is stored in `localStorage["smart-expense-tracker:mode"]` as `auto` (default), `light` or `dark`.
- **The `dark` class.** `html.dark` is set when the mode is `dark`, or when it is `auto` and `prefers-color-scheme: dark` matches.
  - A `matchMedia` change listener keeps `auto` live.
- **Pre-paint script.** A tiny inline `<script>` in `<head>`, before the Tailwind CDN, reads the stored mode and sets the class. This prevents a flash.
  - That script and the mode logic share a pure function `resolveMode(stored, systemDark) -> "light" | "dark"`, unit-tested in Node.
  - The function lives in `theme.js` (`Theme.resolveMode`), with a copy of its one line in the inline script. A test asserts the two agree.
- **`color-scheme`.** `html` gets `color-scheme: light` or `color-scheme: dark`, so native date pickers, selects and scrollbars follow.
- **Address bar colour.** `meta[name=theme-color]` uses the accent 600 shade in light mode and the `canvas` colour in dark mode.
- **Tailwind config.** Set once with `darkMode: "class"`, although the tokens make `dark:` variants mostly unnecessary.

### Mode control

- **Placement.** It is a button in the header controls row, next to the theme picker. It cycles Auto → Light → Dark, or opens a 3-item menu.
  - The builder picks either; the menu is preferred, because cycling hides what the next state is.
- **Label.** An icon plus a label. The label is visible from `lg`, and `sr-only` below `lg`, matching the theme button.
- **New i18n keys:** `modeAuto`, `modeLight`, `modeDark` and `appearance`, in English and Thai.

### Delivery

- **PR 1 — semantic tokens and app-wide themes:**
  - The token CSS variables (light values only) and the Tailwind config.
  - All markup migrated to tokens.
  - `theme.js` writes `--accent-*`, and the charts use tokens.
  - The ban test.
  - Default Violet looks unchanged; other themes now recolour the whole app.
- **PR 2 — dark mode:**
  - The dark token values.
  - The pre-paint script, `resolveMode` and its tests.
  - The mode control and i18n strings.
  - `color-scheme` and `theme-color`.
  - The dark accent derivation.
  - The contrast check.

### Verification

- **Unit tests:** `resolveMode` (all 3 settings × system light/dark); that `Theme.apply()` writes `--accent-*` channels and never touches `tailwind.config` (extend `theme.test.js`); the ban test.
- **Browser:**
  - Screenshots of each tab in Violet light before and after PR 1, compared.
  - Every tab in Emerald and Rose, in light and dark.
  - The edit dialog and the auth screen.
  - At 390px and at desktop width.
- **Contrast:** for every text token on `surface` and `canvas`, in both modes, compute the ratio and require ≥ 4.5 (≥ 3 for `faint`, which is used only for placeholders and large hints).
- **No-flash:** load with the mode stored as `dark` and check that `html` has the `dark` class before the Tailwind script runs.

## Left to the builder

- Exact dark hex values, provided the contrast targets are met.
- Splitting a token where one name hides a visible light-mode difference.
- Menu versus cycle for the mode control (menu preferred).
- File layout: tokens in an inline `<style>` in `index.html`, or a new `tokens.css` (if new, add it to `sw.js` `SHELL`).
