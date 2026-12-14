# Visual redesign, step 1: the new parts

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) to implement this plan task-by-task.

**Goal:** Replace the sentences on the Expeditions card, the SIPHON card and the trip panel with icons, rings, meters and number chips, as shown in the approved mockups (`vm_cards.png`, `vm_panel.png`), with the SIPHON button as shield + "-5%" + cost (option B).

**Architecture:** Same logic and element ids; markup in `index.html`, styles in `src/style.css`, rendering in `src/ui.js`. New icons and a `chip()` helper live in `src/icons.js` (pure, tested). No rules change.

**Spec:** the approved mockups and this conversation. Later steps (not in this plan): vessel cards, Upgrades, Goals, Belt, Captain's log.

## Global Constraints

- Vanilla JS, no new dependencies; logic, saves and balance untouched (all 376 existing tests keep passing).
- Words stay only where needed: card names, button labels, one-line `?` help. Every icon-only control gets an `aria-label`.
- Numbers use the existing `L.fmt`/`L.fmtDur`; icons are 24x24 line icons in the existing style (`stroke-width 1.8`).
- SIPHON button: shield icon, "-5%" (or the real cut when less), and the ore cost with the ore icon. A faint stripe on the meter previews the cut.
- Works at 320 px wide, no horizontal overflow, no console errors. Do not touch version numbers, the Play listing or screenshots.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01T3xLb9o7Sb7u188dH6y5ri`; work on `testing`, push after each task.

## Review Focus

1. Screen-reader and keyboard use: every icon-only button/toggle has an accessible name and state (`aria-pressed`, `aria-label`).
2. Every state still renders: no expedition, away, back, lost, SIPHON at 0 / tiny / 30%, locked (before the first relocation).
3. Numbers on screen equal what the rules pay (chips use the same `tripReward`/`securityCost` calls).
4. Nothing throws in `ui.update` (runs every tick); help toggles do not reset on each tick.

---

### Task 1: Icons and the chip helper

**Files:** Modify `src/icons.js`; Test `tests/icons.test.js` (new).

**Interfaces:** Produces new icon names `ore, data, clock, shield, die, help, vortex, crate, stars, scale` in `icon(name, size)`, and `chip(name, text, cls = '', size = 14): string` returning `<span class="chip cls">svg + escaped text</span>`.

- [ ] **Step 1: Write failing tests** `'every new icon name renders an svg'` (loop over the ten names, expect `<svg` and `viewBox="0 0 24 24"`), `'chip escapes its text and keeps the class'` (`chip('ore','<b>1</b>','dim')` contains `&lt;b&gt;`, not `<b>`, and `class="chip dim"`), `'chip with no text is just an icon'`.
- [ ] **Step 2: Run** `npx vitest run tests/icons.test.js`; fail.
- [ ] **Step 3: Implement** the paths (as in the mockup script) and `chip` (escape `& < > "`).
- [ ] **Step 4: `npm test` passes; commit** `Add icons and a chip helper`.

### Task 2: Expeditions and SIPHON cards

**Files:** Modify `index.html`, `src/style.css`, `src/ui.js`.

- [ ] **Step 1: Markup.** Replace the bodies of `#xp-sect` and `#rv-sect` with the card layouts from the mockup: ring (`#xp-ring` with icon + `#xp-ringt` time), name `#xp-name`, chips `#xp-chips`, button `#xp-btn`; SIPHON icon block, title with chip `#rv-chip` and help button `#rv-help-btn` (`aria-expanded`), meter `#rv-fill` + preview stripe `#rv-prev` + tick labels, help paragraph `#rv-help` (hidden), button `#rv-btn` with `#rv-bn` (shield icon + cut) and `#rv-bc` (ore icon + cost).
- [ ] **Step 2: Styles** from the mockup (`.vcard .ring .chip .chips .meter .ticks .qbtn`), conic ring using `--p`, glow when full, `.sr` visually-hidden helper.
- [ ] **Step 3: `ui.js`.** `updateXp`: idle = rocket ring at 0 + data chip; away = ring at elapsed share with `L.fmtDur`, trip name, die/vortex chips for risky/contested, data chip; back = crate ring (glowing), "Back!", ore and data chips (lost: "Empty-handed" with a die chip); set button label and `aria-label`. `updateRival`: title chip with output loss, meter fill and preview stripe (share minus the cut), button label `-N%` and cost via `setHtml`, `aria-label`; help toggle with `aria-expanded`. Add `setHtml(el, html)` (skip when unchanged).
- [ ] **Step 4: Verify in a browser** with the seeds (idle, away, back, lost, SIPHON 0 / 0.00017 / 0.14 / 0.30) at 390 and 320 px; screenshot and look; no console errors, no overflow.
- [ ] **Step 5: `npm test` passes; commit** `Make the Expeditions and SIPHON cards visual`.

### Task 3: The trip panel

**Files:** Modify `index.html`, `src/style.css`, `src/ui.js`.

- [ ] **Step 1: Markup/JS.** Keep ids `xp-where xp-risk xp-bias xp-trips xp-go xp-data xp-close`. Where = two icon options (stars, vortex) with a `-25%` ore chip on Contested; Trip = three tiles (rocket, short name, clock/ore/data chips) built in `buildXp`; Risk = shield / die with a "30% lost" badge on risky; Bring back = ore / scale ("Mix") / data; bottom bar with time, ore and data chips and the Send button; a `?` button toggling a one-sentence help line. Remove the long note paragraphs.
- [ ] **Step 2: `updateXpPanel`** sets `.on` and `aria-pressed` on the chosen options, updates the chips from `tripReward`/`tripById`, and disables Send with the label "Out" while a trip is out.
- [ ] **Step 3: Verify in a browser** (all choices, 320 px, Escape closes, Android-style Back closes via `closeOverlay`); screenshot and look.
- [ ] **Step 4: `npm test` and `npm run build` pass; commit** `Make the trip panel visual`.

### Task 4: Docs

- [ ] README and BUILD-GUIDE: short note that the new cards and panel are icon-first and describe the SIPHON button (shield, cut, cost); update the "Where" lines. Commit `Document the visual cards`, push `origin testing`.
