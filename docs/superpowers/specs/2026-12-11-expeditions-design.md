# Expeditions (phase 1 of expeditions + research tree)

Date: 2026-12-11. Branch: `testing`. Status: draft for approval.

## Intent and why

Ore Drift players want "more to plan and optimise" (owner's words). Today the
only decisions are what to buy and when to relocate. Expeditions add a
check-in-and-decide loop that fits the game's calm, short-session style: send a
trip out, come back later, collect, choose the next trip.

Expeditions also create **research data**, a new currency. A research tree
(phase 2, its own design) will spend it. Phase 1 must be worth shipping alone.

## Goals

- A repeatable decision every session: which trip, safe or risky, ore or data.
- Works fully offline, no account, no server, no new Play Console declarations.
- Trips run on real elapsed time, so they continue while the app is closed
  (same idea as offline mining).
- Old saves load unchanged; nothing is lost.
- Pure rules in `src/logic.js` with tests, like every other system.

## Non-goals

- No research tree in phase 1 (separate design, after this ships).
- No vessels committed to a trip (rejected approach B). Output maths and
  offline maths are not touched.
- No purchases, ads or leaderboards tied to expeditions.
- No new bottom-nav tab.

## Anti-goals

- A trip must never make a player feel punished for logging off. A failed risky
  trip returns less, never takes anything the player already owns.
- Expeditions must not become the best source of ore. Ore from trips stays
  smaller than what vessels earn in the same time.

## Approaches considered (owner picked C)

- A. Timed trips, no cost. Simple but no tension: always send the longest one.
- B. Commit vessels to trips. Real trade-off, but changes `ops()` and the
  offline calculation, so highest bug and balance risk.
- **C. Trips with a safe-or-risky choice, no fleet cost (chosen).** Planning
  without touching output maths.

## The design

**Trips.** Three trip types, each with a length and a base reward:

| Trip | Length | Ore (minutes of output) | Research data |
|---|---|---|---|
| Survey run | 1 h | 6 | 1 |
| Deep sweep | 4 h | 26 | 5 |
| Long haul | 8 h | 56 | 12 |

(All numbers are first guesses, kept in `data.js` for easy tuning. Ore uses the
same "minutes of output, with a floor" idea as `minutesOfOre`, computed when the
trip is **collected**, so it scales with the player's current output.)

**Variants.** When starting a trip the player picks one of two variants:
- **Safe:** 100% of the base reward, always.
- **Risky:** 160% of the base reward, with a 30% chance the crew returns empty
  (0 ore, 0 data, but the slot is freed immediately and a journal-style line
  explains it).

**Bias.** A second small choice on the same screen: **Ore-heavy** (ore ×1.25,
data ×0.5, rounded, minimum 1 data) or **Data-heavy** (ore ×0.5, data ×1.5).
Default is balanced (×1, ×1).

**Slots.** One slot at the start. A second and third slot are *not* in phase 1;
they are phase 2 research targets. Phase 1 therefore has one trip at a time.

**Outcome timing.** The risk roll happens at **start**, stored hidden in the
save as the trip's outcome (so closing and reopening the app, or editing the
clock, cannot re-roll it). The player learns the result when the trip returns.

**Collecting.** When the trip's end time has passed, the card shows "Collect".
Claiming adds ore via the existing gain path and adds research data. Trips do
not need the app open to complete; they complete by comparing `Date.now()` to
the stored end time.

**Clock safety.** If the device clock moves backwards, a trip's remaining time
is clamped so it never exceeds its length (same approach as supply drop).

**Research data in phase 1.** Collected and shown (logbook line and on the
expedition card), saved, but not spendable until phase 2. The card says so
("Research arrives in a later update") to avoid a dead-end currency feeling.
Phase 1 is still worth shipping for the ore, the decisions and the stats.

**Where it lives (my call).** A new "Expeditions" card on the Fleet tab, under
the cargo pod card (the Fleet tab is where players check in). Tapping it opens a
panel (overlay, same style as the tutorial and journal) with the trip picker.
The bottom bar and the Belt switcher stay unchanged.

**Notifications.** Reuse the existing optional reminders setting: schedule a
local notification for when the trip returns ("Your expedition is back").
No new permission.

**Progress and secrets.** A small `expeditions` chain of commendations
(first return, 10 trips, 3 risky trips survived, one empty return) is a nice
addition but is **left to the builder as optional** so the count of
commendations (72) is not changed without the owner deciding.

## Unlocking, and the first relocation (my reading of the owner's request)

The first relocation becomes a soft wall, then everything is normal:
- Before it, the last two vessels and the last few upgrades show as "needs a
  new belt" and cannot be bought. A short journal line explains it.
- The first relocation unlocks the Expeditions card (and, in phase 2, the
  rival). Before then the card is hidden.
- After it, everything is open and relocating is optional, as today.
- Exactly which vessels and upgrades are locked is left to the builder (guide:
  the wall should bite around the time the first survey point is affordable,
  about 30 minutes of active play, so it never feels like a long block).
- This is my call from the owner's wording; the owner has not confirmed it.

## Save and tests

- New `S.expedition` object: `{ trip, risky, bias, endsAt, ore?:no, outcome }`
  or null when idle; new `S.data` (research data total) and
  `S.stats.trips`, `S.stats.tripsLost`.
- `parseSave` migrates old saves (all default to idle, zero).
- Tests: reward maths, risky roll fixed at start and stored, collect twice
  doesn't pay twice, clock-backwards clamp, save round trip, old save loads.

## Constraints

- Android WebView, Capacitor 8, Vite vanilla JS. No server.
- Balance guard: a slot that is never idle earns about 10-12% of vessel output
  in ore on average (safe, balanced), and no more than about 15% with the best
  bias (ore-heavy). Checked with a `tests/sim.js` style simulation. Risky has an
  expected value of 1.12x safe (0.7 x 1.6), a small edge in exchange for variance.

## Calls I made (change any of them)

- Trips survive relocating; the reward is worked out at **collect time** from the
  output you have then. A wipe-save clears the trip.
- Ore is paid when collected, so waiting longer never loses anything.
- One trip at a time in phase 1.
- Card lives on the Fleet tab, not in a new tab.
- Research data is saved and shown but not spendable until phase 2.

## Left to the builder

Exact numbers (can be tuned), wording, icon, overlay layout, test
organisation, whether to add the optional commendation chain, and the final
placement of the Expeditions card within the Fleet tab.
