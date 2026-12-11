# SIPHON, a rival company (phase 2)

Date: 2026-12-11. Branch: `testing`. Status: draft for approval.
Depends on: expeditions (phase 1, `2026-12-11-expeditions-design.md`).

## Intent and why

The owner wants more depth that rewards planning and optimising. Expeditions
give the loop; a rival gives it stakes. **SIPHON** (Stellar Industrial
Processing & Harvesting Operations Network), a faceless megacorporation, quietly
claims a share of every belt. Players choose how to answer it.

## Goals

- A clear, readable pressure that creates decisions: where to send trips, when
  to defend, whether to just accept the loss.
- Gives expeditions a second purpose (cutting SIPHON's share).
- Unlocks at the first relocation, with expeditions.
- Fits the game's calm, dry tone (SIPHON is polite and bureaucratic).
- Pure rules in `src/logic.js`, tested; old saves load unchanged.

## Non-goals

- No sector map (approach B) and no contracts (approach C) in this phase. The
  design is built so a map could grow from it later.
- No server, accounts, purchases or ads tied to the rival.
- No new bottom-nav tab.

## Anti-goals

- SIPHON must never punish being away. Its share does not grow offline.
- Never a real "game over". The worst case is a modest output cut.
- Never pay-to-win. No purchase affects the rival.

## Approaches considered (owner picked A)

- **A. Pressure meter (chosen).** One number, simple to read and balance.
- B. Sector map. Most planning, but a map screen, more state and balance work.
- C. Contracts. Quest-like, little ongoing tension.

## The design

**Share.** SIPHON holds a share `s` of the belt, from 0 to 30%.

**Cost to the player.** Output and taps are multiplied by `1 - s/3`, so the
worst case is -10%. It enters the same multiplier chain as the survey bonus, and
the header bonus label shows it ("SIPHON -7%") so it is visible.

**Growth.** `s` grows +1 point per 10 minutes of *active* play (app in the
foreground, time actually played), never while the app is closed or the player
is away. Relocating resets `s` to 0.

**Counter-moves (both reduce `s`, never below 0):**
- **Contested-sector trips.** When starting an expedition the player may choose
  "Open space" (as in phase 1) or "Contested sector". Contested trips pay about
  75% of the normal ore and data but cut `s` on return by 6 points (safe) or 10
  points (risky, still subject to the 30% empty-handed roll, which also gives no
  cut). All numbers are guesses, tuned in `data.js`.
- **Hire security.** A button that costs about 15 minutes of output and cuts `s`
  by 5 points. Always available, so SIPHON can never feel unanswerable.

**Where it lives (my call).** A "SIPHON" card on the Fleet tab directly under
the Expeditions card: a meter bar, "SIPHON holds 14%. Your output -4.7%." and a
"Hire security" button. The trip panel gains a destination switch at the top
("Open space" / "Contested sector").

**Tone.** One-line, dry notices ("SIPHON has filed a claim on your belt. They
thank you for your cooperation."). A new journal chapter is *not* required; the
builder may add short flavour strings only.

## Save and tests

- `S.rival = { share }` (0 to 0.30), plus `S.stats.siphonCuts` for the logbook.
- `parseSave` clamps `share` to [0, 0.30]; old saves default to 0.
- Tests: multiplier maths; growth counts only active play; never grows offline;
  capped at 30%; reset on relocation; contested trip cut on collect; empty-handed
  trip cuts nothing; hire-security cost and cut; clamp at 0; save round trip.
- Balance simulation: with no counter-moves the loss is at most 10%; a player who
  sends one contested trip per day should stay under about 3% average loss.

## Constraints

- Android WebView, Capacitor 8, vanilla JS, no server.
- Changes `prodMult`/tap maths slightly, so existing balance tests and
  `tests/sim.js` pacing numbers must be re-checked.

## Calls I made (change any)

- SIPHON starts at the first relocation, not after three.
- Share grows only during active play, 1 point per 10 minutes.
- Cap 30% share, so a max 10% output loss.
- Contested trips pay about 75% of normal.
- Output and taps are both reduced, like the survey bonus.

## Left to the builder

Exact numbers, wording, meter look, whether to add commendations (optional, it
would change the count of 72), and the HUD label placement.
