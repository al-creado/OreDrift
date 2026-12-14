# SIPHON rival Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add SIPHON, a rival company that claims a share of the belt and trims output, which the player answers with contested expedition trips and a "Hire security" button.

**Architecture:** One pure number `S.rival.share` (0 to 0.30) in `src/logic.js`, applied through the same multiplier chain as the survey bonus (`prodMult`, `tapValue`). It grows only during active play, resets on relocation, and is cut by contested trips and by hiring security. UI is a SIPHON card under the Expeditions card, a header pill, and a destination switch in the trip panel.

**Tech Stack:** Vite, vanilla JS, Capacitor 8, Vitest (`npm test`), Playwright in the container for browser checks (`npm run build`, `npx vite preview --port 4173`).

**Spec:** `docs/superpowers/specs/2026-12-11-siphon-rival-design.md` (binding). Builds on `2026-12-12-expeditions.md` (already shipped: `startTrip`, `tripState`, `collectTrip`, `payTrip`, `relocateNow`, `tripReward`, the trip panel, `S.expedition`).

## Global Constraints

- Android WebView, Capacitor 8, vanilla JS, no server, no new permissions, no new bottom-nav tab, no purchases or ads tied to the rival.
- Rules in `logic.js`, numbers in `data.js`, every rule tested.
- SIPHON never punishes being away: share grows only in the active tick (`dt <= 60`), never offline.
- Cap 30% share, so at most -10% output (`1 - share / 3`); output and taps both reduced.
- Unlocks with the first relocation (`S.runs >= 1`), the same as expeditions. Relocating resets share to 0.
- Numbers (all in `data.js`, `RIVAL`): max share 0.30; loss divisor 3; growth 0.01 (one point) per 600 s of active play; hire security costs 15 minutes of output (at least 300 t) and cuts 0.05; contested trips pay 0.75 of normal ore and data and cut 0.06 (safe) or 0.10 (risky); a lost risky trip cuts nothing. Name `SIPHON`, full name "Stellar Industrial Processing & Harvesting Operations Network" (shown once, as a footnote).
- Old saves load unchanged (`rival` missing means share 0). Do not bump `versionCode`/`versionName`, do not touch Play listing files or screenshots. Do not add commendations (count stays 72).
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01T3xLb9o7Sb7u188dH6y5ri`. Work on branch `testing`, push to `origin testing` after each task.

## Review Focus

1. A save with `rival.share` negative, above 0.30, NaN or not a number loads clamped to [0, 0.30] (Task 1).
2. Share never grows while the app is closed or after a long gap (`dt > 60`), and never before the first relocation (Task 2).
3. Relocating while a contested trip is out or banked: share resets to 0, the banked trip's cut must not make it negative (Task 3).
4. A lost risky contested trip cuts nothing, and collecting twice cuts once (Task 3).
5. "Hire security" with too little ore, at 0 share, or before the first relocation does nothing and spends nothing (Task 2).

---

## File Structure

- `src/data.js`: `RIVAL` constants.
- `src/logic.js`: share rules, multiplier integration, security, contested trips; extend `fresh`, `relocate`, `tripReward`, `startTrip`, `collectTrip`/`payTrip`.
- `src/storage.js`: validate `rival` and `expedition.contested`.
- `index.html`, `src/style.css`, `src/ui.js`: SIPHON card, header pill, trip panel destination switch, logbook row.
- `src/main.js`: growth in `tick`, `onHireSecurity`, toasts.
- `tests/logic.test.js`, `tests/storage.test.js`: tests. `README.md`, `docs/BUILD-GUIDE.md`: docs.

---

### Task 1: Data, state and save

**Files:** Modify `src/data.js`, `src/logic.js` (`fresh`), `src/storage.js`; Test `tests/storage.test.js`, `tests/logic.test.js`.

**Interfaces:**
- Produces: `RIVAL = { name: 'SIPHON', fullName, max: 0.30, lossDiv: 3, growth: 0.01 / 600, securityMinutes: 15, securityFloor: 300, securityCut: 0.05, contestedPay: 0.75, contestedCut: { safe: 0.06, risky: 0.10 } }` (growth is per second); `S.rival = { share: number }`; `S.stats.siphonCuts: int`; `S.expedition.contested: boolean`.

- [ ] **Step 1: Write failing tests.** `'fresh state has rival share 0 and siphonCuts 0'` (logic). In storage: `'an old save loads with rival share 0'`, `'rival share is clamped to 0..0.30 and bad values become 0'` (cases -1, 0.9, NaN, 'x', null, `rival: 5`), `'the rival share survives a round trip'`, `'an expedition keeps its contested flag, and a missing flag means false'`. Update the exact-shape tests that list the save keys and `stats` (add `rival`, `siphonCuts: 0`).
- [ ] **Step 2: Run** `npx vitest run tests/storage.test.js tests/logic.test.js`; the new tests fail.
- [ ] **Step 3: Implement** `RIVAL` in `data.js`, `fresh()` fields, and `parseSave` (clamp with `Math.min(RIVAL.max, Math.max(0, num(...)))`; `contested: ex.contested === true`).
- [ ] **Step 4: Run** `npm test`; all pass.
- [ ] **Step 5: Commit** `Add SIPHON data, state and save`.

### Task 2: Rival rules

**Files:** Modify `src/logic.js`; Test `tests/logic.test.js`.

**Interfaces:**
- Consumes: Task 1 state/constants, `minutesOfOre`, `prodMult`, `tapValue`.
- Produces: `rivalActive(S): boolean` (`S.runs >= 1`); `rivalMult(S): number` (`1 - S.rival.share / RIVAL.lossDiv`, but 1 when not active); `growRival(S, sec): void` (adds `sec * RIVAL.growth` capped at `RIVAL.max`, only when active and `sec > 0`); `securityCost(S): number` (`minutesOfOre(S, 15, 300)`); `hireSecurity(S): { ok: boolean, cost: number, cut: number }` (refuses when inactive, share is 0, or ore < cost; else spends ore, cuts `min(share, securityCut)`, increments `stats.siphonCuts`). `prodMult` and `tapValue` multiply in `rivalMult`. `relocate` sets `S.rival.share = 0`.

- [ ] **Step 1: Write failing tests** (describe `'SIPHON'`): `rivalMult` is 1 at share 0 and before the first relocation, `1 - 0.3/3 = 0.9` at the cap; `ops` and `tapValue` drop by exactly that factor (compare against a state with share 0); `growRival` adds 0.01 per 600 s, caps at 0.30, does nothing before the first relocation or for `sec <= 0`; growing in a loop of 60 s steps for 6000 s reaches 0.10; `hireSecurity` cuts 0.05, spends `securityCost`, counts `siphonCuts`, refuses when ore is too low (ore unchanged), at 0 share, and before the first relocation; the cut never goes below 0 (share 0.02 → 0); `relocate` resets share to 0.
- [ ] **Step 2: Run** `npx vitest run tests/logic.test.js -t SIPHON`; fail.
- [ ] **Step 3: Implement** the functions above and the `prodMult`/`tapValue`/`relocate` changes. Fix any existing exact-value test the multiplier touches only if it sets a non-zero share (none should).
- [ ] **Step 4: Run** `npm test`; all pass.
- [ ] **Step 5: Commit** `Add SIPHON rules`.

### Task 3: Contested expedition trips

**Files:** Modify `src/logic.js`; Test `tests/logic.test.js`.

**Interfaces:**
- Consumes: Task 2; expedition functions.
- Produces: `tripReward(S, trip, risky, bias, contested = false)` (ore and data are multiplied by `RIVAL.contestedPay` when contested, ore rounded, data still `>= 1`); `startTrip(S, pick, now, roll)` accepts `pick.contested` (boolean, default false) and stores `expedition.contested`; `collectTrip` and `relocateNow` pay contested trips at the reduced reward, and `collectTrip` (not `relocateNow`, which resets the share anyway) cuts `S.rival.share` by `RIVAL.contestedCut[risky ? 'risky' : 'safe']`, never below 0, only when the trip was not lost, adds to `stats.siphonCuts`, and returns `cut` (number, 0 when none) in its result.

- [ ] **Step 1: Write failing tests:** contested reward is 0.75 of the open-space reward (ore and data); contested safe trip cuts 0.06 and risky 0.10 on collect; a lost risky contested trip pays nothing and cuts nothing; collecting twice cuts once; the cut stops at 0; a contested trip collected via `relocateNow` pays the reduced reward and leaves share at 0 (not negative); open-space trips cut nothing; `startTrip` stores `contested: false` by default.
- [ ] **Step 2: Run** and confirm failures.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run** `npm test`; all pass.
- [ ] **Step 5: Commit** `Add contested sector trips`.

### Task 4: SIPHON card, header pill and trip destination (UI)

**Files:** Modify `index.html`, `src/style.css`, `src/ui.js`.

**Interfaces:** Consumes Tasks 2 and 3. Produces `h.onHireSecurity()` and `h.onStartTrip({ trip, risky, bias, contested })` (the pick now carries `contested`).

- [ ] **Step 1: Markup.** Under `#xp-sect` add `#rv-sect` (hidden until `rivalActive`): a `.card.up` with `.name` "SIPHON", `.desc` (`#rv-note`), a `.track` with `.fill` (`#rv-fill`) scaled to share / max, `.meta` (`#rv-meta`), and a `.buy` button "Hire security" (`#rv-btn`). Add a footnote line with the full name. In the trip panel add a first step "Where to?" `.seg` (`#xp-where`, `data-v="open"` / `"contested"`) above "1. Pick a trip"; renumber nothing. Add a header pill `#rivalpill` after `#bonus`. Add a logbook row "Pushed SIPHON back" (`#st-cuts`), visible with expeditions.
- [ ] **Step 2: Behaviour.** Card note: "SIPHON holds 14%. Your output -4.7%." (use `L.fmtPct`), button label shows the cost, disabled when `hireSecurity` would refuse; pill text "SIPHON -4.7%" shown only when share > 0. Panel: contested summary line "Contested sector: about 75% of the reward, and SIPHON's claim falls 6 points (10 if risky)."; estimates use `tripReward(..., contested)`. Dry notice text in the note at 0 share: "SIPHON has no claim on this belt yet."
- [ ] **Step 3: Verify in a browser** with seeds (`runs: 1`, share 0 / 0.14 / 0.30): card, pill and panel switch at 390 and 320 px wide, no console errors, no horizontal overflow. Screenshot and look.
- [ ] **Step 4: Commit** `Add the SIPHON card, header pill and trip destination`.

### Task 5: Wiring (main.js)

**Files:** Modify `src/main.js`.

- [ ] **Step 1:** In `tick`, in the active branch (`dt <= 60`), call `L.growRival(S, dt)`. Add `onHireSecurity` (calls `L.hireSecurity(S)`, toast "Security hired. SIPHON's claim falls 5 points." or "Not enough ore to hire security.", sound, save, refresh) and pass it in `h`. In `onCollectTrip`, when `r.cut > 0` append "SIPHON's claim fell by N points." to the toast.
- [ ] **Step 2: Browser flow:** seed `runs: 1` with a returned contested trip and share 0.20; collect and check share fell and `stats.siphonCuts` rose; hire security and check ore fell and share fell; reload keeps both. Check growth by waiting a few seconds with a large `Date.now` offset is NOT used (growth must not apply to big gaps): simulate a 2-hour gap via a seeded `last` and confirm share did not grow. `npm test` and `npm run build` pass.
- [ ] **Step 3: Commit** `Wire SIPHON into the game loop`.

### Task 6: Balance check and docs

**Files:** Modify `tests/logic.test.js`, `README.md`, `docs/BUILD-GUIDE.md`.

- [ ] **Step 1: Write the balance tests** (describe `'SIPHON balance'`): with no counter-moves the loss never exceeds 10% (`rivalMult >= 0.9` after growing for 24 h in 60 s steps); a player who plays 60 active minutes a day and sends one safe contested trip a day keeps the average output loss under 3% over 14 simulated days (simulate day by day: grow 3600 s, record `1 - rivalMult`, then collect a contested trip); hiring security twice at the cap costs about 30 minutes of output and cuts 10 points.
- [ ] **Step 2: Run** `npm test`; fix numbers in `data.js` only if the stated rules fail (do not loosen the assertions).
- [ ] **Step 3: Docs.** README "What is in the game" gets a SIPHON bullet; BUILD-GUIDE gets section 3.17 (rules, numbers, the full name footnote), the layout line for the Fleet tab, and the save fields (`rival`, `stats.siphonCuts`, `expedition.contested`).
- [ ] **Step 4: Final checks:** `npm test`, `npm run build`, no console errors in the Task 5 flow. Commit `Check SIPHON balance and document SIPHON`, push `origin testing`.
