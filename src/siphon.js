/*
 * SIPHON's ships on the stage. Pure bookkeeping (no canvas): how many ships a share calls for, and which are
 * arriving, orbiting or leaving. scene.js draws them; the numbers live here so they can be tested.
 */
import { RIVAL } from './data.js';

export const SIPHON_SLOTS = 6; // at the 30% cap there are six ships
export const SIPHON_ARRIVE_S = 1.6; // seconds a new ship takes to fly in
export const SIPHON_LEAVE_S = 2.4; // seconds a ship takes to flee off screen

/** How many ships SIPHON has out for a share: none below half a point, then one per 5 points, at most six. */
export function siphonShipCount(share) {
  if (!(share >= 0.005)) return 0;
  // the small epsilon keeps a leftover like 0.15000000000000002 (after hiring security from the cap) from counting as the next step up
  return Math.min(SIPHON_SLOTS, Math.max(1, Math.ceil((share / RIVAL.max) * SIPHON_SLOTS - 1e-9)));
}

/**
 * ships: [{ slot, age, leaving, leaveT }]. Makes the active (not leaving) ships fill slots 0..target-1: sends new
 * ships in for free slots, and sends ships in higher slots away. Mutates the list.
 */
export function reconcileSiphon(ships, target) {
  const want = Math.max(0, Math.min(SIPHON_SLOTS, Math.floor(target) || 0));
  for (const s of ships) if (!s.leaving && s.slot >= want) { s.leaving = true; s.leaveT = 0; }
  for (let slot = 0; slot < want; slot++) {
    if (!ships.some((s) => !s.leaving && s.slot === slot)) ships.push({ slot, age: 0, leaving: false, leaveT: 0 });
  }
}

/** Advances time: ages ships, and removes those that have finished leaving (at once when motion is reduced). Mutates the list. */
export function stepSiphon(ships, dt, reduced = false) {
  if (!(dt > 0)) return;
  for (let i = ships.length - 1; i >= 0; i--) {
    const s = ships[i];
    s.age += dt;
    if (s.leaving) { s.leaveT += dt; if (reduced || s.leaveT >= SIPHON_LEAVE_S) ships.splice(i, 1); }
  }
}
