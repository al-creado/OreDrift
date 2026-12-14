import { describe, it, expect } from 'vitest';
import { siphonShipCount, reconcileSiphon, stepSiphon, SIPHON_SLOTS, SIPHON_LEAVE_S } from '../src/siphon.js';

const active = (ships) => ships.filter((s) => !s.leaving);

describe('siphonShipCount', () => {
  it('is 0 below half a point, then grows with the share up to 6', () => {
    expect(siphonShipCount(0)).toBe(0);
    expect(siphonShipCount(0.004999)).toBe(0);
    expect(siphonShipCount(0.005)).toBe(1);
    expect(siphonShipCount(0.05)).toBe(1);
    expect(siphonShipCount(0.0501)).toBe(2);
    expect(siphonShipCount(0.1)).toBe(2);
    expect(siphonShipCount(0.14)).toBe(3);
    expect(siphonShipCount(0.3)).toBe(6);
    expect(SIPHON_SLOTS).toBe(6);
  });

  it('copes with nonsense', () => {
    expect(siphonShipCount(0.9)).toBe(6);
    expect(siphonShipCount(-1)).toBe(0);
    expect(siphonShipCount(NaN)).toBe(0);
    expect(siphonShipCount(undefined)).toBe(0);
  });
});

describe('siphonShipCount after repeated hires', () => {
  it('drops one ship per hire from the cap, despite floating-point leftovers', () => {
    let share = 0.3; const counts = [siphonShipCount(share)];
    for (let i = 0; i < 6; i++) { share = Math.max(0, share - 0.05); counts.push(siphonShipCount(share)); }
    expect(counts).toEqual([6, 5, 4, 3, 2, 1, 0]);
  });

  it('is not tipped by a leftover just above a threshold', () => {
    expect(siphonShipCount(0.15000000000000002)).toBe(3);
    expect(siphonShipCount(0.10000000000000002)).toBe(2);
    expect(siphonShipCount(0.05000000000000002)).toBe(1);
  });
});

describe('reconcileSiphon', () => {
  it('sends in ships for the free slots, once', () => {
    const ships = [];
    reconcileSiphon(ships, 3);
    expect(active(ships).map((s) => s.slot)).toEqual([0, 1, 2]);
    expect(ships.every((s) => s.age === 0 && !s.leaving)).toBe(true);
    reconcileSiphon(ships, 3);
    expect(ships).toHaveLength(3);
  });

  it('sends the extra ships away when the target falls, keeping the first slots', () => {
    const ships = [];
    reconcileSiphon(ships, 4);
    reconcileSiphon(ships, 1);
    expect(active(ships).map((s) => s.slot)).toEqual([0]);
    expect(ships.filter((s) => s.leaving).map((s) => s.slot).sort()).toEqual([1, 2, 3]);
    expect(ships.filter((s) => s.leaving).every((s) => s.leaveT === 0)).toBe(true);
  });

  it('brings new ships in while old ones are still leaving, so the active count always equals the target', () => {
    const ships = [];
    reconcileSiphon(ships, 3);
    reconcileSiphon(ships, 1);
    reconcileSiphon(ships, 3);
    expect(active(ships)).toHaveLength(3);
    expect(ships.filter((s) => s.leaving)).toHaveLength(2);
  });

  it('never exceeds the slots', () => {
    const ships = [];
    reconcileSiphon(ships, 99);
    expect(active(ships)).toHaveLength(SIPHON_SLOTS);
  });
});

describe('stepSiphon', () => {
  it('ages ships and removes the ones that finished leaving', () => {
    const ships = [];
    reconcileSiphon(ships, 2);
    stepSiphon(ships, 1);
    expect(ships.every((s) => s.age === 1)).toBe(true);
    reconcileSiphon(ships, 0);
    stepSiphon(ships, SIPHON_LEAVE_S - 0.1);
    expect(ships).toHaveLength(2);
    stepSiphon(ships, 0.2);
    expect(ships).toHaveLength(0);
  });

  it('removes leaving ships at once in reduced motion, and ignores zero time', () => {
    const ships = [];
    reconcileSiphon(ships, 2);
    stepSiphon(ships, 0);
    expect(ships.every((s) => s.age === 0)).toBe(true);
    reconcileSiphon(ships, 0);
    stepSiphon(ships, 0.01, true);
    expect(ships).toHaveLength(0);
  });
});
