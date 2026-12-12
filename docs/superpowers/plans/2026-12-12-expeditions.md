# Expeditions (and the first-belt gate) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add timed expeditions (safe/risky, ore/data bias) that unlock at the first relocation, plus the soft wall that makes the first relocation necessary.

**Architecture:** Pure rules and constants go in `src/logic.js` and `src/data.js` (the project's pattern: rules stay testable without a browser). One new save field `S.expedition` (null when idle), a `S.data` counter and two `stats` counters. UI is a Fleet-tab card that opens an overlay panel built like the journal/policy overlays. Trips run on real time (`endsAt`), and the risky roll is made once at start and stored.

**Tech Stack:** Vite, vanilla JS, Capacitor 8 (Android), Vitest (`npm test`), Playwright is installed in the container for browser checks (`npm run build`, then `npx vite preview --port 4173`).

**Spec:** `docs/superpowers/specs/2026-12-11-expeditions-design.md`. Phase 2 (SIPHON, `2026-12-11-siphon-rival-design.md`) gets its own plan after this ships. Do not build any SIPHON code here.

## Global Constraints

- Android WebView, Capacitor 8, vanilla JS, no server, no new permissions, no new bottom-nav tab.
- Rules live in `src/logic.js`, numbers in `src/data.js`; every rule has a Vitest test.
- Old saves must load unchanged; a save with no expedition fields means "idle, 0 data".
- Trips use real elapsed time (`Date.now()` vs `endsAt`), so they continue while the app is closed.
- Research data is collected and shown but **not spendable** (card says "Research arrives in a later update").
- Numbers (all in `data.js`): trips 1 h / 4 h / 8 h; ore 6 / 26 / 56 minutes of output; data 1 / 5 / 12; risky ×1.6 with a 30% empty-handed chance; ore-heavy ×1.25 ore ×0.5 data; data-heavy ×0.5 ore ×1.5 data; one slot.
- Do not change `versionCode`/`versionName`, `package.json` version, Play listing files or screenshots (the owner decides when).
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01T3xLb9o7Sb7u188dH6y5ri`. Work on branch `testing`; push to `origin testing` after each task.
- Deviation from the spec, on purpose: the first-relocation wall is explained by a one-line note on the locked card, not a new journal chapter (chapters are sequential and counted in the Play listing; adding one is a separate decision).

## Review Focus

1. Device clock moved backwards (or forwards) while a trip is out: remaining time never exceeds the trip length; forwards just completes. Test in Task 2.
2. Closing and reopening the app mid-trip, and pressing Collect twice: the stored outcome never re-rolls and the reward is paid once. Tests in Task 1 (round trip) and Task 2.
3. Relocating or wiping while a trip is out: relocating keeps the trip; wipe clears it; the reward at collect uses the output at that moment. Test in Task 2.
4. A corrupt save (unknown trip id, NaN `endsAt`, `expedition` not an object, negative `data`): loads as idle / 0. Test in Task 1.
5. A player already holding a gated vessel mid-first-run keeps it and can keep buying it; after the first relocation nothing is gated. Test in Task 3.

---

## File Structure

- `src/data.js`: add `TRIPS`, `TRIP_RISKY`, `TRIP_BIAS`, `FIRST_BELT`.
- `src/logic.js`: trip rules, `expeditionsUnlocked`, gate rules; extend `fresh()`, `buyVessel`, `buyUpgrade`.
- `src/storage.js`: migrate/validate the new fields in `parseSave`.
- `src/native.js`: trip-return reminder.
- `index.html`, `src/style.css`, `src/ui.js`: Fleet card, trip panel, locked-card note, logbook rows.
- `src/main.js`: handlers, tick, toasts, reminders, overlay close.
- `tests/logic.test.js`, `tests/storage.test.js`, `tests/sim.js`: tests and sim fix.
- `README.md`, `docs/BUILD-GUIDE.md`: document the new systems.

---

### Task 1: Data, state and save migration

**Files:**
- Modify: `src/data.js`, `src/logic.js` (`fresh`), `src/storage.js` (`parseSave`)
- Test: `tests/storage.test.js`, `tests/logic.test.js`

**Interfaces:**
- Produces (data.js): `TRIPS: {id:'survey'|'sweep'|'haul', name, hours, minutes, data, floor}[]` (floors 100 / 400 / 900 t); `TRIP_RISKY = { mult: 1.6, loseChance: 0.3 }`; `TRIP_BIAS = { ore: {ore:1.25,data:0.5}, balanced: {ore:1,data:1}, data: {ore:0.5,data:1.5} }`; `FIRST_BELT = { vessels: ['foundry','collector'], upCost: 600000 }`.
- Produces (state): `S.expedition: null | { trip: string, risky: boolean, bias: 'ore'|'balanced'|'data', startedAt: number, endsAt: number, lost: boolean }`, `S.data: number` (int), `S.stats.trips`, `S.stats.tripsLost` (ints).

- [ ] **Step 1: Write failing tests** in `tests/storage.test.js` (names): `'a save with no expedition fields loads idle with 0 data'`, `'an expedition survives a save round trip, including the stored lost outcome'`, `'a corrupt expedition loads as idle'` (cases: unknown trip id, `endsAt` NaN, `expedition: 5`, `bias: 'x'`, `endsAt` more than the trip's length after `now` is clamped to `now + hours*3600e3`), `'negative or fractional data is cleaned to a non-negative integer'`. In `tests/logic.test.js`: `'fresh state has expedition null, data 0, trips 0, tripsLost 0'`.
- [ ] **Step 2: Run** `npx vitest run tests/storage.test.js tests/logic.test.js` and confirm the new tests fail.
- [ ] **Step 3: Implement** the data constants, the `fresh()` fields, and `parseSave` validation (use the file's existing `isObj/int/num` helpers; an expedition is kept only if `trip` is a known id, `bias` is a known key, `startedAt`/`endsAt` are finite, and `endsAt` is clamped to `now + trip.hours*3600*1000`; `lost` coerced with `=== true`).
- [ ] **Step 4: Run** the full suite `npm test`; expect all pass.
- [ ] **Step 5: Commit** `Add expedition data, state and save migration`.

### Task 2: Trip rules

**Files:**
- Modify: `src/logic.js`
- Test: `tests/logic.test.js`

**Interfaces:**
- Consumes: Task 1 constants/state, `minutesOfOre(S, min, floor)`, `gain(S, x, reward)`.
- Produces:
  - `expeditionsUnlocked(S): boolean` (true when `S.runs >= 1`).
  - `tripById(id): trip | undefined`.
  - `tripReward(S, trip, risky: boolean, bias: string): { ore: number, data: number }` where `ore = Math.round(minutesOfOre(S, trip.minutes, trip.floor) * riskMult * TRIP_BIAS[bias].ore)` and `data = Math.max(1, Math.round(trip.data * riskMult * TRIP_BIAS[bias].data))`, `riskMult = risky ? 1.6 : 1`.
  - `startTrip(S, pick: {trip: string, risky: boolean, bias: string}, now: number, roll: number): boolean` (false when locked, already out, or unknown trip/bias; else sets `S.expedition` with `lost = pick.risky && roll < TRIP_RISKY.loseChance`).
  - `tripState(S, now): { phase: 'idle'|'away'|'back', msLeft: number, trip?: trip, risky?: boolean, lost?: boolean }` (`msLeft = min(endsAt - now, trip.hours*3600e3)`, so a clock moved backwards never lengthens a trip).
  - `collectTrip(S, now): null | { ore, data, lost, trip }` (null unless phase is `back`; pays ore via `gain(S, ore, true)`, adds `S.data`, increments `stats.trips` and, if lost, `stats.tripsLost`; sets `S.expedition = null`).

- [ ] **Step 1: Write failing tests** (describe `'expeditions'`): `tripReward` for each trip with balanced/safe (use a state with fixed owned vessels so `ops>0` and a state with `ops=0` hitting the floors); risky ×1.6 values; ore-heavy and data-heavy values and `data >= 1` always; `startTrip` refuses when `runs === 0`, when a trip is already out, and for unknown ids; the roll: `roll 0.29` + risky → `lost true`, `roll 0.3` → `lost false`, safe never lost; `tripState` is `away` before and `back` at/after `endsAt`; clock moved backwards by an hour mid-trip leaves `msLeft` ≤ trip length; `collectTrip` returns null while away, pays once (second call null), pays `ore: 0, data: 0` when lost but still clears the slot and increments `tripsLost`; relocating keeps `S.expedition` and the reward is computed from the output at collect time (collect after buying more vessels pays more).
- [ ] **Step 2: Run** `npx vitest run tests/logic.test.js -t expeditions`; confirm failures.
- [ ] **Step 3: Implement** the five functions in `src/logic.js` per the signatures above.
- [ ] **Step 4: Run** `npm test`; all pass.
- [ ] **Step 5: Commit** `Add expedition rules`.

### Task 3: First-belt gate (rules)

**Files:**
- Modify: `src/logic.js` (`buyVessel`, `buyUpgrade`), `tests/sim.js`
- Test: `tests/logic.test.js`

**Interfaces:**
- Produces: `vesselNeedsBelt(S, g): boolean` (`S.runs < 1 && FIRST_BELT.vessels.includes(g.id) && own(S, g.id) === 0`) and `upgradeNeedsBelt(S, u): boolean` (`S.runs < 1 && u.cost >= FIRST_BELT.upCost && !S.ups[u.id]`). `buyVessel` returns `{ ok:false, n:0, cost:0, milestones:[], belt:true }` and `buyUpgrade` returns `false` when gated.

- [ ] **Step 1: Write failing tests** (describe `'first belt gate'`): foundry and collector cannot be bought on a fresh state with huge ore (`ok:false, belt:true`, ore unchanged); `tune2` and any upgrade with `cost >= 600000` cannot be bought; cheaper ones can; after `runs = 1` all can; a state with `runs 0` that already owns a foundry can keep buying foundries (item 5 of Review Focus); relocating (`relocate(S)` on a qualifying state) clears the gate.
- [ ] **Step 2: Run** and confirm failures.
- [ ] **Step 3: Implement** the two predicates and the early returns. In `tests/sim.js` set `S.runs = 1` right after `fresh(0)` so existing pacing tests ignore the gate (add a comment), and add a test that a first-run greedy player still reaches 1,000,000 total ore within 35 minutes at 3 taps/second with the gate on (use a `firstRun: true` option that skips the `runs = 1`).
- [ ] **Step 4: Run** `npm test`; fix any existing test that buys a gated item on a fresh state by setting `S.runs = 1` in that test only.
- [ ] **Step 5: Commit** `Make the first relocation necessary`.

### Task 4: Fleet card, trip panel and locked-card notes (UI)

**Files:**
- Modify: `index.html`, `src/style.css`, `src/ui.js`
- Test: `tests/logic.test.js` only for any new pure helper (formatting helpers stay in `logic.js`)

**Interfaces:**
- Consumes: Task 2 and 3 functions; `h.getState()` and the existing `h` handler pattern in `ui.js` header comment.
- Produces: new `h` handlers `onStartTrip(pick)` and `onCollectTrip()`; `ui` method names stay as the file already exports (follow the pod/supply card pattern).

- [ ] **Step 1: Markup.** Under the `#pod-sect` block in `#tab-fleet` add `#xp-sect` (a `.card.up` with `.name` "Expeditions", `.desc`, `.meta`, and a `.buy` button) and add an overlay `#xp-panel.journal` next to `#journal`/`#policy` with the three steps (trip cards, Safe/Risky `.seg`, bias `.seg`) and a summary + "Send expedition" `.btn.primary`. Reuse the classes and copy shown in the approved mockups (panel headings "1. Pick a trip", "2. Safe or risky", "3. What to bring back").
- [ ] **Step 2: Behaviour in `ui.js`.** Hidden until `expeditionsUnlocked(S)`. States: idle ("No crew out. Send a trip for ore and research data.", button "Plan trip"), away (remaining time via `L.fmtDur`, button disabled "Away"), back ("<trip name> is back!", button "Collect" + reward text; if `lost`, the collect toast says the crew returned empty-handed). The panel shows estimates from `tripReward` for the chosen risky/bias, "Research data N" and the line "Research arrives in a later update". Sending calls `h.onStartTrip({trip, risky, bias})`.
- [ ] **Step 3: Gate notes.** In `updateFleet` / the upgrades list, when `needsBelt` is true, show the card locked with the line "Needs a new belt. Relocate once to unlock." and a disabled button.
- [ ] **Step 4: Logbook.** Add rows "Expeditions" (`stats.trips`) and "Research data" (`S.data`), visible once `expeditionsUnlocked`.
- [ ] **Step 5: Verify in a browser.** `npm run build`, `npx vite preview --port 4173`, seed a save through `addInitScript` (key `oredrift.v1`, see `SAVE_KEY` in `storage.js`) with `runs: 1`: confirm the card in each of the three states, the panel scrolls at 320 px wide, the locked note appears with `runs: 0`, and there are no console errors. Screenshot each state and look at them.
- [ ] **Step 6: Commit** `Add the expeditions card and trip panel`.

### Task 5: Wiring, reminders and lifecycle (main.js, native.js)

**Files:**
- Modify: `src/main.js`, `src/native.js`
- Test: browser check (rules are already tested)

**Interfaces:**
- Consumes: `L.startTrip`, `L.collectTrip`, `L.tripState`; `native.scheduleReminders(now, hasFleet, podAt = 0)`.
- Produces: `native.scheduleReminders(now, hasFleet, podAt = 0, tripAt = 0)` and a fourth notification id (`ID_TRIP = 4`) included in `cancelReminders`.

- [ ] **Step 1: Handlers.** In `main.js` add `onStartTrip(pick)` (calls `L.startTrip(S, pick, Date.now(), Math.random())`, saves, refreshes, toast "Expedition sent. Back in <time>.") and `onCollectTrip()` (calls `L.collectTrip`, toast "Expedition back: +<ore> t and <data> research data." or the empty-handed message, plays an existing sound, saves). Add both to the `h` object passed to the UI.
- [ ] **Step 2: Tick.** Make sure the per-second UI refresh updates the card (follow how `updatePod` is called).
- [ ] **Step 3: Android back and overlay.** Register `#xp-panel` with the same `closeOverlay` hook the journal and policy use so the system Back button closes it first.
- [ ] **Step 4: Reminder.** `scheduleReminders` takes `tripAt`; when `tripAt > now + 60000` push `{ id: ID_TRIP, title: 'Ore Drift', body: 'Your expedition is back.', isExactNotification: false, schedule: { at: new Date(tripAt), allowWhileIdle: true } }`. `onHide` passes `S.expedition && S.expedition.endsAt > now ? S.expedition.endsAt : 0`.
- [ ] **Step 5: Wipe.** Confirm `onWipe` returns to `fresh()` (expedition null, data 0) and the card hides.
- [ ] **Step 6: Verify in the browser:** seed a save with `runs: 1` and a trip whose `endsAt` is a few seconds ahead; confirm Away becomes Collect, collecting pays once, a lost trip pays nothing, and reload mid-trip keeps the same outcome. `npm test` and `npm run build` pass.
- [ ] **Step 7: Commit** `Wire expeditions into the game loop and reminders`.

### Task 6: Balance check and docs

**Files:**
- Modify: `tests/logic.test.js`, `README.md`, `docs/BUILD-GUIDE.md`

- [ ] **Step 1: Write the balance test** `'a never-idle expedition slot earns about 10-12% of vessel output, at most 15% ore-heavy'`: for a state with output well above the floors, for each trip assert `tripReward(S, trip, false, 'balanced').ore / (ops(S) * 3600 * trip.hours)` is between 0.09 and 0.12 and the ore-heavy ratio ≤ 0.15; assert the risky expected value `0.7 * reward(risky) / reward(safe)` is between 1.11 and 1.13 (use ore and data separately).
- [ ] **Step 2: Run** `npm test`; fix numbers in `data.js` only if the assertions in the spec's balance rule fail (do not loosen the assertions).
- [ ] **Step 3: Docs.** Add a short "Expeditions" and "First relocation" section to `README.md` and the rules/layout sections of `docs/BUILD-GUIDE.md` (trip table, safe/risky, bias, unlock, gate, research data not yet spendable, where the card lives).
- [ ] **Step 4: Final checks:** `npm test`, `npm run build`, no console errors in the browser run from Task 5.
- [ ] **Step 5: Commit** `Check expedition balance and document expeditions`, then push `origin testing`.

---

## Self-review notes

- Spec coverage: trips, variants, bias, one slot, outcome rolled at start, collecting, clock safety, research data shown but unspent, Fleet-tab placement, reminder, first-relocation gate and unlock, balance guard, save and tests are all owned by a task above. The optional expedition commendations are skipped on purpose (YAGNI; they change the count of 72). SIPHON is out of scope and gets its own plan.
- Known follow-ups for the SIPHON plan: contested-sector destination switch on the trip panel and the `prodMult` change.
