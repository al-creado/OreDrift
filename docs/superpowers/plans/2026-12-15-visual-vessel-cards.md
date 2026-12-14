# Visual redesign, step 2: the vessel cards

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline).

**Goal:** Replace the sentences on the Fleet tab's vessel cards with a ring (count and progress to the next doubling), one output chip and a price button, as in the approved mockup (`vvm_cards_c.png`).

**Architecture:** A pure helper `vesselRing(S, g)` in `src/logic.js` (tested) feeds `buildFleet`/`updateFleet` in `src/ui.js`; markup is built in JS (as now), styles in `src/style.css`, three new icons (`bolt`, `lock`, `star`) in `src/icons.js`. No rules change; ids/handlers stay (`h.onBuy(g, mode)`).

**Spec:** the approved mockup and this conversation.

## Global Constraints
- Rules, saves and balance untouched; all 382 existing tests keep passing.
- Words only where needed; each card has an accessible name (aria-label on the chips group, and on the buy button starting with its visible words). Decorative icons stay `aria-hidden`.
- States: owned, none owned yet (shows the one-line description), maxed (all 6 doublings), unknown vessel (dashed, ring fills as you mine toward revealing it), gated by the first relocation (dashed, "relocate" chip, locked button).
- Works at 320 px, at 150% font and in 8-bit mode (use `minmax(0, 1fr)`, wrapping chips, no new class names that collide with existing ones: check `grep -n "^\.name\|^\.count\|^\.badge" src/style.css` before naming).
- Do not change version numbers, the Play listing or screenshots. Commit trailers: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01T3xLb9o7Sb7u188dH6y5ri`. Work on `testing`, push after each task.

## Review Focus
1. Milestone edges: exactly at a milestone (10, 25, 50, 100, 150, 200), 0 owned, above the last milestone (maxed), huge counts (1000, the MAX_BUY cap).
2. Every state renders and nothing throws in `ui.update` (runs every tick); buying still works from the new button and the ×1/×10/Max switch still changes the amount.
3. Numbers on screen equal the rules (total rate = n x each x milestoneMult x prodMult; cost from `bulkCost`).
4. Big fonts, 8-bit mode, 320 px: no overlap or sideways overflow.

### Task 1: Icons and the ring helper
**Files:** Modify `src/icons.js`, `src/logic.js`; Test `tests/icons.test.js`, `tests/logic.test.js`.
**Interfaces:** Produces icons `bolt`, `lock`, `star`; `vesselRing(S, g): { n, prev, next, progress, maxed }` where `prev` is the last milestone at or below `n` (0 if none), `next` the first milestone above `n` (null when maxed), `progress` is 0..100 toward `next` (`(n - prev) / (next - prev) * 100`; 100 when maxed), `maxed` is `next === null`.
- [ ] Failing tests: new icon names render (extend the list in `tests/icons.test.js`); `vesselRing` at n = 0, 9, 10, 24, 25, 199, 200, 1000 with the exact `prev/next/progress/maxed` values; `n` comes from `S.owned`.
- [ ] Implement; `npm test`; commit `Add vessel icons and the ring helper`.

### Task 2: The cards
**Files:** Modify `src/ui.js` (`buildFleet`, `updateFleet`), `src/style.css`.
- [ ] Build `.vc` cards (ring with count and `/next`, name, flavour line, chips, buy button) in `buildFleet`; render all five states in `updateFleet` with `setHtml`/`setText` (no per-tick DOM writes when unchanged); description shown only when none owned; accessible names as in the constraints.
- [ ] Browser check with seeded saves (none owned, owned, at a milestone, maxed, unknown vessel, `runs: 0` gated) at 390 px, 320 px, 150% font and 8-bit mode: screenshots, no overlap/overflow, no console errors; buy once and check ore falls and count rises; the ×10 switch changes the button.
- [ ] `npm test`, `npm run build`; commit `Make the vessel cards visual`.

### Task 3: Docs and review
- [ ] README and BUILD-GUIDE Fleet tab lines; commit and push; one independent review.
