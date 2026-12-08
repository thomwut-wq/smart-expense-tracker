# Semantic Colours, App-wide Themes and Dark Mode — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every UI colour comes from semantic CSS-variable tokens, so that themes recolour the whole app, all text meets WCAG AA, and a dark mode (Auto / Light / Dark) works with no flash.

**Architecture:**
- **`tokens.css`** holds every token as RGB channels: light values in `:root`, dark values in `html.dark`.
- **The Tailwind config** is written once, statically, and maps semantic names to `rgb(var(--x) / <alpha-value>)`. Markup in `index.html` and in `app.js` strings uses only those names.
- **`theme.js`** loads in `<head>` before the body paints. It writes the per-theme accent channels and the `dark` class at load time, which is what prevents a flash. It never touches `tailwind.config`.

**Tech Stack:** Vanilla ES5 JS, Tailwind Play CDN v3, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-semantic-colors-dark-mode-design.md`

**Delivery:** Tasks 1–3 are PR 1 (tokens, app-wide themes, contrast). Tasks 4–6 are PR 2 (dark mode). Open PR 1 after Task 3, then start Task 4 on a branch cut from PR 1's branch.

## Global Constraints

- Never write `tailwind.config` after the initial inline config; `theme.test.js` enforces this, and it must stay green.
- ES5 in browser files. No new dependencies, no build step.
- New UI strings in both `en` and `th`.
- Every new browser file goes into `sw.js` `SHELL`, and `CACHE` is bumped (to `smart-expense-tracker-v4`).
- Contrast: all informational text is ≥ 4.5:1 in both modes and under every theme. Large text and UI parts are ≥ 3:1.
- With Violet in light mode, Task 2 must look the same to the eye. Buttons, text, borders and charts are unchanged; pastel washes may shift slightly. Only Task 3 may change light-mode colours on purpose.
- Allowed literal colours:
  - `text-white`, `bg-white/{15,20,25,30,35}`, `text-white/{60,70}` and `ring-white/{20,30}`, used on accent or gradient backgrounds;
  - `DEFAULT_CATEGORY_COLORS` and user category colours;
  - the theme swatch's inline `background`.

## Review Focus

1. **Switching theme while in dark mode** must apply that theme's *dark* accent values, not its light ones. Tested in Task 5 (`Theme.set` under dark writes dark channels).
2. **The OS switches light/dark while the app is open in Auto** (for example sunset on a phone). The app follows without a reload. Tested in Task 4 (the `matchMedia` listener calls `apply`).
3. **Returning Emerald + Dark user, first paint:** there is no white flash and no violet accent. Tested in Task 4/5: loading `theme.js` with stored `emerald` and `dark` sets the `dark` class and the emerald channels before `DOMContentLoaded`.
4. **localStorage unavailable** (Safari private mode, or blocked storage) when `theme.js` runs at load. No exception is thrown and the defaults apply (violet, auto). Tested in Task 4.
5. **Colours created in `app.js` strings**: budget rows, category list, report deltas, sync badge and chart SVG. They follow tokens too. Task 2's ban test scans `app.js`, and Task 6's browser pass checks those screens in dark.

---

### Task 1: Token infrastructure and theme channels (PR 1)

**Files:**
- Create: `tokens.css` (light values only for now)
- Modify:
  - `index.html` head: `<link rel="stylesheet" href="tokens.css">` before the Tailwind CDN script, and the Tailwind `colors` config.
  - `theme.js`: `THEMES` shades, `apply()`, and apply at load.
  - `sw.js`: add `./tokens.css` to `SHELL`, and bump `CACHE` to v4.
- Test: `theme.test.js` (extend) and a new `tokens.test.js`.

**Interfaces:**
- **Produces CSS variables (RGB channels, e.g. `124 58 237`):**
  - Neutrals: `--canvas`, `--surface`, `--sunken`, `--subtle`, `--line`, `--line-strong`, `--ink`, `--ink-2`, `--ink-3`, `--ink-4`, `--muted`, `--muted-2`, `--faint`.
  - Accent: `--accent-{50,100,300,400,500,600,700,800}`, `--accent2-{50,500,600,700}`.
  - Status: `--positive-{50,100,400,500,600,700}`, `--negative-{50,100,400,500,600,700}`, `--warning-{50,100,400,500,600,700}`, `--info-{100,700}`.
- **Produces Tailwind colour names:** `canvas`, `surface`, `sunken`, `subtle`, `line`, `line-strong`, `ink`, `ink-2`, `ink-3`, `ink-4`, `muted`, `muted-2`, `faint`; and `accent.{50…800}`, `accent2.{50,500,600,700}`, `positive.*`, `negative.*`, `warning.*`, `info.*`. Each maps to `rgb(var(--…) / <alpha-value>)`.
- **Produces in `theme.js`:**
  - `Theme.hexToChannels(hex: string) -> string`, e.g. `"#7c3aed"` → `"124 58 237"`.
  - `Theme.getThemes()[id]` gains `colors[300]`, `colors[400]`, `colors[800]` and `partner: {50, 500, 600, 700}`.
  - `Theme.apply()` writes `--accent-*`, `--accent2-*` and `--canvas` as channels. It no longer writes `--brand-*`, which nothing reads.
  - `theme.js` calls `apply()` once at load when `document` exists.

**Light values (today's shades):**
- Neutrals:
  - `surface` white; `sunken` slate-50; `subtle` slate-100; `line` slate-200; `line-strong` slate-300.
  - `ink` slate-900; `ink-2` slate-800; `ink-3` slate-700; `ink-4` slate-600; `muted` slate-500; `muted-2` slate-400; `faint` slate-300.
- Status:
  - `positive` = emerald, `negative` = rose and `warning` = amber, at the same shade numbers.
  - `info-100` = sky-100 and `info-700` = sky-700.
- `canvas` is accent-50 at 30 % over white. `apply()` computes it, because today's body is `bg-violet-50/30`.
- Theme shades 300/400/800 use Tailwind palette values for each hue.
- Partner ramps use Tailwind palette values:
  - violet → purple; indigo → violet; emerald → teal; rose → pink.
  - amber → orange; sky → cyan; teal → cyan; slate → gray.

- [ ] **Step 1: Failing tests.**
  - **`theme.test.js`:**
    - `hexToChannels("#7c3aed") === "124 58 237"`.
    - After `Theme.set("emerald")`, the style map has `--accent-600 === "5 150 105"` and `--accent2-600 === "13 148 136"` (teal-600).
    - Every theme has `colors[50,100,300,400,500,600,700,800]` and `partner[50,500,600,700]`, as 7-character hex.
    - Loading `theme.js` with `localStorage.getItem` returning `"rose"` sets `--accent-600` to rose-600 channels with no `set()` call (apply at load).
    - The existing "never writes `tailwind.config`" test still passes.
  - **`tokens.test.js`:**
    - Every `var(--x)` referenced in the Tailwind config in `index.html` is defined in `tokens.css` `:root`, or is written by `Theme.apply()` (the `--accent*` and `--canvas` names).
    - `tokens.css` `:root` values are three integers 0–255.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. Write `tokens.css`, the Tailwind config `colors` and `darkMode: "class"` in the existing inline config, the `theme.js` changes, and the `sw.js` changes.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "Add semantic colour tokens and write theme accents as CSS variables".

### Task 2: Migrate all markup to tokens, and the ban test (PR 1)

**Files:**
- Modify: `index.html` and `app.js` (colour classes, and chart/budget hex colours).
- Test: `colors.test.js` (new).
- Temporary: a one-off codemod at `.superpowers/migrate-colors.js` (git-ignored scratch, not committed).

**Interfaces:**
- Consumes: the Tailwind colour names from Task 1.
- Produces: markup that uses only tokens and allowlisted literals.

**Mapping (prefixes `bg|text|border|ring|from|via|to|divide|placeholder|fill|stroke`, with the `/NN` opacity and any `hover:`/`focus:`/`sm:`… variant kept):**

| From | To |
|---|---|
| `slate-50`, `-100`, `-200` | `sunken`, `subtle`, `line` |
| `slate-300` | `text-` → `faint`; any other prefix → `line-strong` |
| `slate-400`, `-500`, `-600`, `-700`, `-800`, `-900` | `muted-2`, `muted`, `ink-4`, `ink-3`, `ink-2`, `ink` |
| `violet-N`, `purple-N`, `fuchsia-600` | `accent-N`, `accent2-N`, `accent2-600` |
| `emerald-N`, `rose-N`, `amber-N`, `sky-N` | `positive-N`, `negative-N`, `warning-N`, `info-N` |
| `teal-50` | `positive-50` |
| `orange-400` | `warning-500` |
| `pink-50` | `accent2-50` on the `#authScreen` line; `negative-50` elsewhere (the card washes) |
| `bg-white`, `bg-white/80`, `ring-white`, `hover:bg-white` (no `/NN`, or `/80`) | `bg-surface`, `bg-surface/80`, `ring-surface`, `hover:bg-surface` |
| `text-white` on a line that contains `from-slate-800` (the 4 dark buttons) | `text-surface` |
| body `bg-violet-50/30` | `bg-canvas` |

The `app.js` hex colours:
- Chart axis text `#94a3b8` → the class `fill-muted-2`.
- Grid `#e2e8f0` → `stroke-line`.
- Income/expense series and the budget-bar colours → the matching status token, via `style="…: rgb(var(--positive-500))"` or a `fill-`/`stroke-`/`bg-` class.
- Hex in `DEFAULT_CATEGORY_COLORS` and in the theme swatch stays.

- [ ] **Step 1: Failing test `colors.test.js`.**
  - For `index.html` and `app.js`, collect every match of `/\b(?:[a-z-]+:)*(bg|text|border|ring|from|via|to|divide|placeholder|fill|stroke)-(slate|gray|violet|purple|fuchsia|pink|amber|emerald|rose|sky|indigo|teal|orange|green|red|black|white)(?:-\d{2,3})?(?:\/\d+)?\b/g`.
  - Remove the allowlist from Global Constraints.
  - Assert the list is empty, and print the offenders.
  - Also assert that `app.js` has no `fill="#` or `stroke="#` attributes.
- [ ] **Step 2:** Run `node --test colors.test.js`. Expected: FAIL listing about 480 offenders.
- [ ] **Step 3: Capture "before" evidence.**
  - Checkout `main`'s `index.html` and `app.js`. Run the app at 1280×800 in light mode with Violet. Take screenshots of Dashboard (with data), Transactions, Budgets (one budget at 85 %), Settings, the edit dialog and the auth screen.
  - Also record the `getComputedStyle` colours of about 15 sample elements: body background, card background, heading, label, input border, primary button, active tab, income amount, expense amount, chip, budget bar, chart axis text, grid line, dark button, footer.
- [ ] **Step 4: Run the codemod over both files, then hand-fix whatever the test still reports.** Read each remaining line; context decides.
- [ ] **Step 5:** Run `npm test`. Expected: all pass, including `colors.test.js`.
- [ ] **Step 6: Visual check.**
  - Same screens, same data. Compare with the "before" evidence. The 15 computed colours must match exactly, except the pastel washes (teal/pink → positive/negative), which may differ.
  - Then switch to Emerald and confirm the buttons, active tab, focus ring and links are green. The header was already green.
- [ ] **Step 7:** Commit: "Use semantic colour tokens everywhere; themes now recolour the whole app".

### Task 3: Contrast fixes with a contrast test (PR 1)

**Files:**
- Modify: `tokens.css`, `theme.js` (`THEMES` gain `fg` and `solid` choices), `index.html` and `app.js` (class swaps below).
- Test: `contrast.test.js` (new).

**Interfaces:**
- Consumes: `tokens.css` and `Theme.getThemes()`.
- Produces:
  - Tokens `--accent-fg`, `--accent-solid` and `--accent2-solid`, written by `apply()`, with Tailwind names `accent-fg`, `accent-solid` and `accent2-solid`.
  - `Theme.contrast(hexA: string, hexB: string) -> number`, the WCAG relative-luminance ratio.
  - `THEMES[id].fg` and `.solid`, each a shade key (`600`, `700` or `800`). `partner.solid` is a shade key too.

- [ ] **Step 1: Failing `contrast.test.js`**, using `Theme.contrast` and the light values parsed from `tokens.css`. Each check needs a ratio ≥ 4.5:
  - `ink`, `ink-2`, `ink-3`, `ink-4` and `muted`, each on `surface`, `sunken` and `canvas`. Use Violet's canvas, and also the worst theme's canvas.
  - `positive-700`, `negative-600`, `warning-700` and `info-700`, each on `surface` and on its own `-50`.
  - `surface` on `ink-2` (the dark buttons).
  - For every theme:
    - `colors[fg]` on white and on that theme's canvas;
    - white on `colors[solid]`;
    - white on `partner[solid]`.
  - The test also asserts that `index.html` and `app.js` have no `text-muted-2`, no `text-faint` except the date-range "–" separator, no `text-positive-600`/`text-warning-600`, and no `text-accent-600`.
- [ ] **Step 2:** Run it. Expected: FAIL. Known failures today:
  - `muted-2` on white is 2.6;
  - Amber, Emerald, Teal and Sky `600` on white;
  - white on amber-600 is 3.2;
  - the class checks.
- [ ] **Step 3: Fix.**
  - **Text classes:**
    - `text-muted-2` → `text-muted`, keeping `placeholder:`/`hover:` variants.
    - Informational `text-faint` (empty states, the date hint) → `text-muted`.
    - `text-positive-600` → `text-positive-700`; `text-warning-600` → `text-warning-700`; `text-accent-600` → `text-accent-fg`.
    - In `app.js`, change the matching strings: `statusClass`, the report deltas and the sync badge.
  - **Primary gradient buttons:** `from-accent-600 to-accent2-600` → `from-accent-solid to-accent2-solid`. The hover state becomes `hover:brightness-95`.
  - **`THEMES` values:**
    - `fg` and `solid` are `600` where the 600 shade passes, otherwise `700`.
    - Partner `solid`: orange and cyan → `700`; teal for emerald → `700`.
  - **Leftover `muted-2`:** keep the token only if non-text uses remain, such as icons or borders; otherwise delete it from `tokens.css`, the config and the `tokens.test.js` expectations.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5: Browser check in light mode, Violet and Amber**, on Dashboard, Transactions, Budgets and the auth screen. Labels are slightly darker grey, and income is a deeper green. Amber buttons are amber-700 with white text, and amber links are amber-700.
- [ ] **Step 6:** Commit "Meet WCAG AA contrast in light mode under every theme". Then push the branch and open PR 1 with before/after screenshots and the list of intended visual changes.

### Task 4: Mode resolution, no-flash class and live Auto (PR 2)

**Files:**
- Modify: `theme.js`.
- Test: `theme.test.js`.

**Interfaces:**
- Produces:
  - `Theme.resolveMode(stored: string|null, systemDark: boolean) -> "light"|"dark"`:
    - `"dark"` → `"dark"`;
    - `"light"` → `"light"`;
    - anything else (`"auto"`, `null`, junk) → `systemDark ? "dark" : "light"`.
  - `Theme.getMode() -> "auto"|"light"|"dark"`, the stored setting, defaulting to `"auto"`.
  - `Theme.setMode(mode: string) -> void`: stores it (an invalid value becomes `"auto"`), then calls `apply()`.
  - `Theme.isDark() -> boolean`.
  - `apply()` also does the following:
    - toggles `document.documentElement.classList` `dark`;
    - sets `document.documentElement.style.colorScheme` to `"dark"` or `"light"`;
    - sets the `meta[name=theme-color]` content: accent 600 hex in light mode, the dark `canvas` hex in dark mode.
  - At load, `theme.js` registers a `matchMedia("(prefers-color-scheme: dark)")` change listener that calls `apply()`. It uses `addEventListener`, falling back to `addListener`.
  - Storage key: `smart-expense-tracker:mode`.
- **Ruling recorded in the plan:** the spec's separate inline pre-paint script is replaced by `theme.js` itself. It is already a blocking `<script>` in `<head>` and applies at load (Task 1), so it runs before first paint with no duplicated theme table. The spec's goal (no flash) is unchanged.

- [ ] **Step 1: Failing tests in `theme.test.js`.**
  - **`resolveMode` truth table (6 cases).** Stored `dark`/`light`/`auto` × system `true`/`false`, plus `null` and `"junk"` with system `true` → `"dark"`.
  - **Load-time apply.** Loading with stored mode `"dark"` and theme `"emerald"` adds `dark` to the fake `classList` and sets `colorScheme` `"dark"` at load, with no calls.
  - **Live Auto.** Loading with stored mode `"auto"` and a fake `matchMedia` whose `matches` starts `false`, then firing its change listener with `matches = true`, adds `dark` (Review Focus 2).
  - **Blocked storage.** When `localStorage.getItem` throws, loading does not throw, and the result is violet with mode `"auto"` (Review Focus 4).
  - **Invalid mode.** `setMode("nope")` stores `"auto"`.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement the `theme.js` changes listed above.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit "Resolve Auto/Light/Dark and apply the mode before first paint".

### Task 5: Dark token values and dark accents (PR 2)

**Files:**
- Modify: `tokens.css` (an `html.dark { … }` block) and `theme.js` (`apply()` writes dark accent channels when `isDark()`).
- Test: `contrast.test.js` and `theme.test.js`.

**Interfaces:**
- Consumes: `Theme.isDark()` and `Theme.contrast()`.
- Produces: dark values for every token in `tokens.css`. In dark mode `apply()` writes:
  - `--accent-50` and `--accent-100`: the `colors[500]` shade mixed over the dark `surface` at 12 % and 22 %, precomputed in JS;
  - `--accent-fg`: `colors[400]`, or `colors[300]` if 400 fails 4.5 on the dark `surface`;
  - `--accent-solid` and `--accent2-solid`: unchanged from light, since white on them already passes;
  - `--canvas`: the dark canvas, with no theme tint;
  - `--accent2-50`: the partner 500 at 12 % over the surface.
- Starting dark values from the spec. Tune them until the contrast test passes:
  - canvas `#0b1220`, surface `#111a2e`, sunken `#0d1526`, subtle `#1b2540`, line `#26324d`, line-strong `#36446a`;
  - ink `#f1f5f9`, ink-2 `#e2e8f0`, ink-3 `#cbd5e1`, ink-4 `#cbd5e1`, muted `#94a3b8`, faint `#475569`;
  - status 700/600 text shades become the 300/400 equivalents, and status 50/100 become 15 %/25 % mixes of the 500 shade over the surface.

- [ ] **Step 1: Failing tests.**
  - **`contrast.test.js`.** Repeat every light check using the `html.dark` values. The theme checks use the dark `fg` rule. Also check `ink` on `ink-2`, i.e. the dark buttons with `text-surface` on `bg-ink-2` in dark.
  - **`theme.test.js`.** In dark mode, `Theme.set("emerald")` writes the dark `--accent-fg` (emerald-400 channels `52 211 153`), not emerald-600 (Review Focus 1).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the dark values and the dark branch of `apply()`.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit "Dark mode colour values for every token and theme".

### Task 6: Mode control, i18n and the full browser pass (PR 2)

**Files:**
- Modify:
  - `index.html`: a mode button and menu next to `#themeToggle`, using the theme dropdown's pattern and the same classes.
  - `app.js`: bind the menu, keep its label and icon in sync, and close it on outside click like the theme dropdown.
  - `i18n.js`: the new strings.
- Test: `app.test.js` (static checks).

**Interfaces:**
- Consumes: `Theme.getMode()` and `Theme.setMode()`.
- Produces: i18n keys, in English / Thai:
  - `appearance`: "Appearance" / "การแสดงผล";
  - `modeAuto`: "Auto" / "อัตโนมัติ";
  - `modeLight`: "Light" / "สว่าง";
  - `modeDark`: "Dark" / "มืด".
- The icons are 🖥️ for Auto, ☀️ for Light and 🌙 for Dark. The label span uses `sr-only lg:not-sr-only`, like `#themeLabel`. The button has `aria-haspopup="menu"` and `aria-expanded`. Each menu item is `role="menuitemradio"` with `aria-checked`.

- [ ] **Step 1: Failing static tests in `app.test.js`.**
  - The four keys exist in `en` and `th`, and the Thai `modeDark` differs from the English.
  - `index.html` contains `id="modeToggle"` and three `data-mode=` items, with values `auto`, `light` and `dark`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the control.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5: Browser pass.**
  - **Matrix:** the Violet, Emerald and Amber themes; Light and Dark; widths 390 and 1280. Cover every tab, the edit dialog (open), the auth screen, the theme menu and the mode menu, the session-warning banner (force-show it), and a budget at 85 % and at 110 %. Take a screenshot of each in dark, and check that no white or near-white box remains.
  - **Live Auto:** set the mode to Auto and emulate the colour-scheme change. The page follows without a reload.
  - **No flash:** store `dark` and `emerald`, then reload. Check that `document.documentElement.classList.contains("dark")` and the emerald channels are already set in a `DOMContentLoaded` listener added from the very first inline script. Also check the screenshot of the first frame, if capturable.
  - **Native controls:** in dark, the date input and selects render dark (`color-scheme`).
- [ ] **Step 6:** Commit "Add the Auto/Light/Dark control". Then push and open PR 2, with screenshots of the dark mode matrix.
