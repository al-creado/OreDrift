import { describe, it, expect } from 'vitest';
import { GENS, UPS, ACHS, PRODUCTS, ACH_GROUPS, RANKS, JOURNAL, SKINS, STREAK_TIERS, TRIPS, TRIP_RISKY } from '../src/data.js';
import * as L from '../src/logic.js';
import { simulate } from './sim.js';

const g = (id) => GENS.find((x) => x.id === id);
const u = (id) => UPS.find((x) => x.id === id);
const NOW = 1_000_000;
const D = (y, m, d) => new Date(y, m - 1, d, 12);
const state = (patch = {}) => Object.assign(L.fresh(NOW), patch);

describe('data', () => {
  it('has 7 vessels, 15 upgrades and 72 commendations with unique ids', () => {
    expect(GENS).toHaveLength(7);
    expect(UPS).toHaveLength(15);
    expect(new Set(UPS.map((x) => x.id)).size).toBe(15);
    const tiers = ['u1', 'u2', 'u3', 'u4'].map((id) => ACHS.find((a) => a.id === id));
    expect(tiers.map((a) => a.t)).toEqual([3, 6, 10, UPS.length]);   // spread across the list; the last always asks for every upgrade
    expect(tiers[3].desc).toContain(String(UPS.length));
    expect(ACHS).toHaveLength(72);
    expect(new Set(ACHS.map((a) => a.id)).size).toBe(72);
  });
});

describe('costs and buying', () => {
  it('unit cost is base * 1.15^owned', () => {
    const S = state({ owned: { drone: 3 } });
    expect(L.unitCost(S, g('drone'))).toBeCloseTo(15 * 1.15 ** 3, 9);
    expect(L.unitCost(state(), g('laser'))).toBe(100);
  });

  it('bulk cost of 1 is the ceiling of the unit cost', () => {
    expect(L.bulkCost(state(), g('drone'), 1)).toBe(15);
    const S = state({ owned: { drone: 1 } }); // 17.25
    expect(L.bulkCost(S, g('drone'), 1)).toBe(18);
  });

  it('bulk cost of n matches the geometric sum', () => {
    const S = state();
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += 15 * 1.15 ** i;
    expect(L.bulkCost(S, g('drone'), 10)).toBe(Math.ceil(sum));
    expect(L.bulkCost(S, g('drone'), 10)).toBe(305);
  });

  it('maxBuy buys the most affordable and never overspends', () => {
    expect(L.maxBuy(state({ ore: 14 }), g('drone'))).toBe(0);
    expect(L.maxBuy(state({ ore: 15 }), g('drone'))).toBe(1);
    expect(L.maxBuy(state({ ore: 305 }), g('drone'))).toBe(10);
    expect(L.maxBuy(state({ ore: 304 }), g('drone'))).toBe(9);
    for (const ore of [50, 999, 1e4, 1e6, 1e9]) {
      const S = state({ ore });
      const n = L.maxBuy(S, g('drone'));
      expect(L.bulkCost(S, g('drone'), n)).toBeLessThanOrEqual(ore);
      if (n < 1000) expect(L.bulkCost(S, g('drone'), n + 1)).toBeGreaterThan(ore);
    }
  });

  it('maxBuy is capped at 1000 per press', () => {
    expect(L.maxBuy(state({ ore: 1e300 }), g('drone'))).toBe(1000);
  });

  it('max mode always shows at least 1, even when unaffordable', () => {
    expect(L.buyQty(state({ ore: 0 }), g('drone'), 'max')).toBe(1);
    expect(L.buyQty(state({ ore: 305 }), g('drone'), 'max')).toBe(10);
    expect(L.buyQty(state(), g('drone'), 10)).toBe(10);
  });

  it('buyVessel spends ore, adds units and refuses when short', () => {
    const S = state({ ore: 20 });
    S.daily = null;
    const r = L.buyVessel(S, g('drone'), 1);
    expect(r).toMatchObject({ ok: true, n: 1, cost: 15 });
    expect(S.ore).toBe(5);
    expect(L.own(S, 'drone')).toBe(1);
    const r2 = L.buyVessel(S, g('drone'), 10);
    expect(r2.ok).toBe(false);
    expect(S.ore).toBe(5);
    expect(L.own(S, 'drone')).toBe(1);
  });

  it('buyVessel reports every milestone crossed', () => {
    const S = state({ ore: 1e9, owned: { drone: 8 } });
    expect(L.buyVessel(S, g('drone'), 20).milestones).toEqual([10, 25]);
    expect(L.buyVessel(S, g('drone'), 1).milestones).toEqual([]);
  });

  it('bulk buys count units toward the buy mission', () => {
    const S = state({ ore: 1e9 });
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'buy', target: 20, progress: 0, claimed: false },
      { type: 'tap', target: 5, progress: 0, claimed: false },
      { type: 'mine', target: 5, progress: 0, claimed: false }] };
    L.buyVessel(S, g('drone'), 10);
    expect(S.daily.missions[0].progress).toBe(10);
    L.buyVessel(S, g('drone'), 10);
    L.buyVessel(S, g('drone'), 10);
    expect(S.daily.missions[0].progress).toBe(20); // clamped at target
  });

  it('buyUpgrade is one-time and needs enough ore', () => {
    const S = state({ ore: 99 });
    expect(L.buyUpgrade(S, u('bits'))).toBe(false);
    S.ore = 150;
    expect(L.buyUpgrade(S, u('bits'))).toBe(true);
    expect(S.ore).toBe(50);
    S.ore = 1000;
    expect(L.buyUpgrade(S, u('bits'))).toBe(false);
    expect(S.ore).toBe(1000);
  });
});

describe('reveal rules', () => {
  it('first vessel is always visible; others at 40% of base cost', () => {
    const S = state();
    expect(L.revealed(S, GENS[0], 0)).toBe(true);
    expect(L.revealed(S, GENS[1], 1)).toBe(false);
    S.total = 39.9;
    expect(L.revealed(S, GENS[1], 1)).toBe(false);
    S.total = 40;
    expect(L.revealed(S, GENS[1], 1)).toBe(true);
  });

  it('an owned vessel stays revealed after a reset of the run total', () => {
    expect(L.revealed(state({ total: 0, owned: { laser: 1 } }), GENS[1], 1)).toBe(true);
  });

  it('upgrades are listed at 30% of cost and hidden once installed', () => {
    const S = state({ total: 29 });
    expect(L.visibleUps(S).map((x) => x.id)).toEqual([]);
    S.total = 30;
    expect(L.visibleUps(S).map((x) => x.id)).toEqual(['bits']);
    S.ups.bits = true;
    expect(L.visibleUps(S)).toEqual([]);
  });
});

describe('milestones', () => {
  it('each threshold doubles output and they stack', () => {
    const expected = { 0: 1, 9: 1, 10: 2, 24: 2, 25: 4, 49: 4, 50: 8, 100: 16, 149: 16, 150: 32, 199: 32, 200: 64, 500: 64 };
    for (const [n, m] of Object.entries(expected)) expect(L.milestoneMult(+n)).toBe(m);
  });

  it('applies to vessel output', () => {
    expect(L.ops(state({ owned: { drone: 9 } }))).toBeCloseTo(0.9, 9);
    expect(L.ops(state({ owned: { drone: 10 } }))).toBeCloseTo(2, 9);
    expect(L.ops(state({ owned: { drone: 200 } }))).toBeCloseTo(200 * 0.1 * 64, 9);
  });
});

describe('output and tap formulas', () => {
  it('sums every vessel', () => {
    const S = state({ owned: { drone: 1, laser: 1, tug: 1, barge: 1, refinery: 1, foundry: 1, collector: 1 } });
    expect(L.ops(S)).toBeCloseTo(0.1 + 1 + 8 + 47 + 260 + 1400 + 7800, 6);
  });

  it('each tune upgrade multiplies output, and they stack', () => {
    const base = { owned: { laser: 10 } }; // 10 * 1 * 2 = 20
    expect(L.ops(state(base))).toBe(20);
    expect(L.ops(state({ ...base, ups: { tune1: true } }))).toBeCloseTo(25, 9);
    expect(L.ops(state({ ...base, ups: { tune2: true } }))).toBeCloseTo(30, 9);
    expect(L.ops(state({ ...base, ups: { tune3: true } }))).toBeCloseTo(40, 9);
    expect(L.ops(state({ ...base, ups: { tune1: true, tune2: true, tune3: true } }))).toBeCloseTo(20 * 1.25 * 1.5 * 2, 9);
  });

  it('tap and uplink upgrades do not change ore per second', () => {
    const S = state({ owned: { laser: 10 }, ups: { bits: true, plasma: true, hammer: true, pulse: true, uplink: true, uplink2: true } });
    expect(L.ops(S)).toBe(20);
  });

  it('survey points add 10% each and commendations 1% each', () => {
    const S = state({ owned: { laser: 10 }, power: 3 });
    S.ach = { t1: true, t2: true, o1: true, f1: true, c1: true };
    expect(L.surveyMult(S)).toBeCloseTo(1.3, 9);
    expect(L.achMult(S)).toBeCloseTo(1.05, 9);
    expect(L.ops(S)).toBeCloseTo(20 * 1.3 * 1.05, 9);
  });

  it('base tap is 1 and each tap upgrade multiplies it', () => {
    expect(L.tapValue(state(), NOW, 0)).toBe(1);
    expect(L.tapValue(state({ ups: { bits: true } }), NOW, 0)).toBe(2);
    expect(L.tapValue(state({ ups: { bits: true, plasma: true } }), NOW, 0)).toBe(4);
    expect(L.tapValue(state({ ups: { bits: true, plasma: true, hammer: true } }), NOW, 0)).toBe(12);
    expect(L.tapValue(state({ ups: { bits: true, plasma: true, hammer: true, pulse: true } }), NOW, 0)).toBe(60);
  });

  it('uplinks add 5% then another 10% of ore per second', () => {
    expect(L.tapValue(state({ ups: { uplink: true } }), NOW, 1000)).toBeCloseTo(1 + 50, 9);
    expect(L.tapValue(state({ ups: { uplink: true, uplink2: true } }), NOW, 1000)).toBeCloseTo(1 + 150, 9);
  });

  it('with every upgrade, survey points and commendations', () => {
    const S = state({ power: 2, ups: Object.fromEntries(UPS.slice(0, 9).map((x) => [x.id, true])), owned: { drone: 10 } }); // the original nine
    S.ach = { t1: true, t2: true };
    const o = L.ops(S);
    // output: 10*0.1*2 = 2, tunes 1.25*1.5*2 = 3.75, survey 1.2, ach 1.02
    expect(o).toBeCloseTo(2 * 3.75 * 1.2 * 1.02, 9);
    // tap: 2*2*3*5 = 60, survey 1.2, ach 1.02, plus 15% of ops
    expect(L.tapValue(S, NOW, o)).toBeCloseTo(60 * 1.2 * 1.02 + o * 0.15, 9);
  });

  it('frenzy multiplies ops and the base part of a tap by 7, not the uplink part', () => {
    const S = state({ owned: { laser: 10 }, ups: { uplink: true }, frenzyUntil: NOW + 5000 });
    expect(L.ops(S, NOW)).toBe(140);
    expect(L.ops(S)).toBe(20); // no-frenzy rate used for rewards
    expect(L.ops(S, NOW + 6000)).toBe(20); // expired
    expect(L.tapValue(S, NOW, 140)).toBeCloseTo(7 + 7, 9);
  });

  it('tap() adds ore, counts the tap and advances the tap mission', () => {
    const S = state({ ups: { bits: true } });
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'tap', target: 3, progress: 0, claimed: false },
      { type: 'mine', target: 100, progress: 0, claimed: false },
      { type: 'comet', target: 2, progress: 0, claimed: false }] };
    expect(L.tap(S, NOW)).toBe(2);
    expect(S).toMatchObject({ ore: 2, total: 2, allTime: 2, taps: 1 });
    expect(S.daily.missions[0].progress).toBe(1);
    expect(S.daily.missions[1].progress).toBe(2);
  });
});

describe('survey points and relocate', () => {
  it('gain is floor(sqrt(total / 1e6))', () => {
    expect(L.prestigeGain(state({ total: 999_999 }))).toBe(0);
    expect(L.prestigeGain(state({ total: 1e6 }))).toBe(1);
    expect(L.prestigeGain(state({ total: 3_999_999 }))).toBe(1);
    expect(L.prestigeGain(state({ total: 4e6 }))).toBe(2);
    expect(L.prestigeGain(state({ total: 1e10 }))).toBe(100);
  });

  it('next point needs (gain+1)^2 * 1e6', () => {
    expect(L.nextPointAt(state({ total: 1e6 }))).toBe(4e6);
    expect(L.nextPointAt(state({ total: 0 }))).toBe(1e6);
  });
  it('points get dearer the more you hold, so relocating cannot be spammed', () => {
    expect(L.pointCost(state({ power: 0 }))).toBe(1e6);
    expect(L.pointCost(state({ power: 10 }))).toBeCloseTo(8e6, 3);        // (1 + 10/10)^3
    expect(L.pointCost(state({ power: 99 }))).toBeCloseTo(1e6 * 10.9 ** 3, 0);
    // with 10 bonus steps a run that mined 1M earns nothing now; it needs 8M for the first step
    expect(L.prestigeGain(state({ power: 10, total: 1e6 }))).toBe(0);
    expect(L.prestigeGain(state({ power: 10, total: 8e6 }))).toBe(1);
    expect(L.prestigeGain(state({ power: 10, total: 32e6 }))).toBe(2);
    expect(L.nextPointAt(state({ power: 10, total: 8e6 }))).toBe(32e6);
    const pv = L.relocatePreview(state({ power: 10, total: 8e6 }));
    expect(pv.gain).toBe(1); expect(pv.nextAt).toBe(32e6); expect(pv.progress).toBe(0);
  });

  it('previews what relocating would do without changing anything', () => {
    const cost = 1e6 * 1.2 ** 3; // 2 points held -> each new point costs 1.728M
    const S = state({ points: 2, power: 2, total: 8e6, ore: 1234, owned: { drone: 3, laser: 4 }, ups: { bits: true, tune1: true } });
    const before = JSON.stringify(S);
    const p = L.relocatePreview(S);
    expect(JSON.stringify(S)).toBe(before);
    expect(p.gain).toBe(2);
    expect(p).toMatchObject({ pointsBefore: 2, pointsAfter: 3 }); // one survey point, though the bonus grows by two steps
    expect(p.nextAt).toBeCloseTo(9 * cost, 3);
    expect(p.surveyBefore).toBeCloseTo(0.2, 9);
    expect(p.surveyAfter).toBeCloseTo(0.4, 9);
    expect(p.bonusBefore).toBeCloseTo(0.2, 9);
    expect(p.bonusAfter).toBeCloseTo(0.4, 9);
    expect(p.ratio).toBeCloseTo(1.4 / 1.2, 9);
    expect(p.progress).toBeCloseTo((8e6 - 4 * cost) / (5 * cost), 9);
    expect(p.lose).toEqual({ ore: 1234, vessels: 7, upgrades: 2, run: 8e6 });
  });

  it('the preview matches what relocating really gives', () => {
    const S = state({ points: 3, power: 3, total: 9e6, owned: { laser: 10 }, ach: { t1: true }, iap: { removeAds: false, starter: false, boost: true } });
    const p = L.relocatePreview(S), opsBefore = L.ops(S);
    L.relocate(S);
    S.owned = { laser: 10 };
    expect(S.points).toBe(p.pointsAfter);
    expect(L.achMult(S) * L.iapMult(S) * L.surveyMult(S) - 1).toBeCloseTo(p.bonusAfter, 9);
    expect(L.ops(S) / opsBefore).toBeCloseTo(p.ratio, 9);
  });

  it('always gives exactly 1 survey point, however big the run; the bonus is what grows', () => {
    const small = state({ total: 1e6 }), huge = state({ total: 1e12 });
    const gs = L.relocate(small), gh = L.relocate(huge);
    expect(gs).toBe(1); expect(gh).toBe(1000);            // bonus steps: floor(sqrt(total / 1M))
    expect(small.points).toBe(1); expect(huge.points).toBe(1);
    expect(small.power).toBe(1); expect(huge.power).toBe(1000);
    expect(L.surveyMult(huge)).toBeCloseTo(1 + 0.1 * 1000, 9);
    const pv = L.relocatePreview(state({ total: 1e12 }));
    expect(pv.pointsAfter - pv.pointsBefore).toBe(1);
    expect(L.relocatePreview(state({ total: 1e5 })).pointsAfter).toBe(0); // nothing to relocate yet: no point
  });

  it('preview with no points yet shows progress toward the first one', () => {
    const p = L.relocatePreview(state({ total: 4e5 }));
    expect(p.gain).toBe(0);
    expect(p.progress).toBeCloseTo(0.4, 9);
    expect(p.nextAt).toBe(1e6);
    expect(p.ratio).toBe(1);
    expect(L.relocatePreview(state({ total: 0 })).progress).toBe(0);
  });

  it('includes commendations and the shop boost in the total bonus', () => {
    const S = state({ points: 1, power: 1, total: 2e6, ach: { t1: true, sh1: true }, iap: { removeAds: false, starter: false, boost: true } });
    const p = L.relocatePreview(S);
    const other = 1.015 * 1.25;
    expect(p.bonusBefore).toBeCloseTo(1.1 * other - 1, 9);
    expect(p.bonusAfter).toBeCloseTo(1.2 * other - 1, 9);
  });

  it('is refused below 1 point and leaves state alone', () => {
    const S = state({ total: 5e5, ore: 7, owned: { drone: 3 } });
    expect(L.relocate(S)).toBe(0);
    expect(S.owned.drone).toBe(3);
    expect(S.runs).toBe(0);
  });

  it('resets the run and keeps permanent progress', () => {
    const S = state({
      ore: 1e6, total: 16e6, allTime: 5e7, taps: 123, points: 2, power: 2, runs: 1,
      owned: { drone: 40 }, ups: { bits: true }, sound: false, streak: 4, lastSupply: '2026-01-02',
      frenzyUntil: NOW + 1000,
    });
    S.ach = { t1: true };
    S.stats = { comets: 5, missions: 6, best: 7 };
    S.daily = { day: '2026-01-02', chest: true, missions: [] };
    expect(L.relocate(S)).toBe(3);
    expect(S).toMatchObject({ ore: 0, total: 0, owned: {}, ups: {}, points: 3, power: 5, runs: 2 }); // +1 survey point, +3 bonus steps
    expect(S).toMatchObject({ allTime: 5e7, taps: 123, sound: false, streak: 4, lastSupply: '2026-01-02' });
    expect(S.ach).toEqual({ t1: true });
    expect(S.stats).toEqual({ comets: 5, missions: 6, best: 7 });
    expect(S.daily.chest).toBe(true);
  });

  it('each point boosts output by 10%', () => {
    const S = state({ total: 4e6, owned: { laser: 10 } });
    const before = L.ops(S);
    L.relocate(S);
    S.owned = { laser: 10 };
    expect(L.ops(S)).toBeCloseTo(before * 1.2, 9);
  });
});

describe('offline earnings', () => {
  it('pays half rate and ignores frenzy', () => {
    const S = state({ owned: { laser: 10 }, frenzyUntil: NOW + 1e9 }); // 20 t/s
    const r = L.applyOffline(S, 100);
    expect(r).toEqual({ gain: 1000, capped: false });
    expect(S.ore).toBe(1000);
    expect(S.allTime).toBe(1000);
  });

  it('caps at 8 hours', () => {
    const S = state({ owned: { laser: 10 } });
    const r = L.applyOffline(S, 8 * 3600);
    expect(r).toEqual({ gain: 20 * 8 * 3600 * 0.5, capped: false });
    const S2 = state({ owned: { laser: 10 } });
    const r2 = L.applyOffline(S2, 30 * 3600);
    expect(r2.gain).toBe(20 * 8 * 3600 * 0.5);
    expect(r2.capped).toBe(true);
  });

  it('returns null when there is no fleet', () => {
    const S = state();
    expect(L.applyOffline(S, 3600)).toBeNull();
    expect(S.ore).toBe(0);
  });

  it('counts toward the mine mission', () => {
    const S = state({ owned: { laser: 10 } });
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'mine', target: 5000, progress: 0, claimed: false },
      { type: 'tap', target: 1, progress: 0, claimed: false },
      { type: 'buy', target: 1, progress: 0, claimed: false }] };
    L.applyOffline(S, 100);
    expect(S.daily.missions[0].progress).toBe(1000);
  });
});

describe('frenzy', () => {
  it('starts from now', () => {
    const S = state();
    L.startFrenzy(S, NOW, 30);
    expect(S.frenzyUntil).toBe(NOW + 30000);
    expect(L.frenzyOn(S, NOW)).toBe(true);
    expect(L.frenzyLeft(S, NOW + 10000)).toBe(20);
    expect(L.frenzyOn(S, NOW + 30000)).toBe(false);
    expect(L.frenzyLeft(S, NOW + 40000)).toBe(0);
  });

  it('stacks by extending the current end', () => {
    const S = state();
    L.startFrenzy(S, NOW, 30);
    L.startFrenzy(S, NOW + 10000, 30);
    expect(S.frenzyUntil).toBe(NOW + 60000);
  });

  it('starting after expiry restarts from now', () => {
    const S = state({ frenzyUntil: NOW - 5000 });
    L.startFrenzy(S, NOW, 30);
    expect(S.frenzyUntil).toBe(NOW + 30000);
  });

  it('is capped at 120 seconds from now', () => {
    const S = state();
    for (let i = 0; i < 10; i++) L.startFrenzy(S, NOW, 60);
    expect(S.frenzyUntil).toBe(NOW + 120000);
    L.startFrenzy(S, NOW + 50000, 60); // cap moves with now
    expect(S.frenzyUntil).toBe(NOW + 170000);
  });
});

describe('comets', () => {
  it('schedules the next comet 40-90 s after a miss and 50-110 s after a catch', () => {
    expect(L.FIRST_COMET_MS).toBe(25000);
    expect(L.cometDelayMs(false, 0)).toBe(40000);
    expect(L.cometDelayMs(false, 1)).toBe(90000);
    expect(L.cometDelayMs(true, 0)).toBe(50000);
    expect(L.cometDelayMs(true, 1)).toBe(110000);
  });

  it('60% of flyers are supply ships and 40% comets', () => {
    expect(L.SUPPLY_SHIP_CHANCE).toBe(0.6);
    expect(L.pickFlyer(0)).toBe('ship');
    expect(L.pickFlyer(0.599)).toBe('ship');
    expect(L.pickFlyer(0.6)).toBe('comet');
    expect(L.pickFlyer(0.999)).toBe('comet');
  });

  it('two comets in a row guarantee a supply ship next', () => {
    expect(L.GUARANTEE_AFTER).toBe(2);
    expect(L.pickFlyer(0.99, ['comet', 'comet'])).toBe('ship');
    expect(L.pickFlyer(0.99, ['ship', 'comet', 'comet'])).toBe('ship');
    expect(L.pickFlyer(0.99, ['comet'])).toBe('comet');             // one comet is not enough
    expect(L.pickFlyer(0.99, ['comet', 'ship'])).toBe('comet');     // a ship in between resets the count
    expect(L.pickFlyer(0.99, ['comet', 'ship', 'comet'])).toBe('comet');
    expect(L.pickFlyer(0.99, [])).toBe('comet');
    expect(L.pickFlyer(0.1, ['comet', 'comet'])).toBe('ship');
  });

  it('over many flyers there are never three comets in a row, and ships stay at least 60%', () => {
    let seed = 12345;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const history = [];
    let ships = 0, run = 0, longest = 0;
    for (let i = 0; i < 5000; i++) {
      const kind = L.pickFlyer(rand(), history);
      history.push(kind); if (history.length > 4) history.shift();
      if (kind === 'ship') { ships++; run = 0; } else { run++; longest = Math.max(longest, run); }
    }
    expect(longest).toBeLessThanOrEqual(2);
    expect(ships / 5000).toBeGreaterThan(0.6);
    expect(ships / 5000).toBeLessThan(0.8);
  });

  it('a supply ship gives a temporary x7 boost for 30 s and no ore', () => {
    const S = state({ owned: { laser: 10 } });
    expect(L.catchSupplyShip(S, NOW)).toEqual({ kind: 'frenzy', sec: 30 });
    expect(S.frenzyUntil).toBe(NOW + 30000);
    expect(S.ore).toBe(0);
    expect(S.stats.comets).toBe(1);
    expect(L.ops(S, NOW + 1000)).toBe(140); // 20 t/s x 7
  });

  it('catching ships back to back stacks the boost up to the cap', () => {
    const S = state();
    L.catchSupplyShip(S, NOW);
    L.catchSupplyShip(S, NOW + 1000);
    expect(S.frenzyUntil).toBe(NOW + 60000);
  });

  it('a comet drops a random 5 to 25 minutes of output, at least 300 t, and no boost', () => {
    const V = state({ owned: { laser: 10 } }); // 20 t/s
    expect(L.catchComet(V, 0)).toMatchObject({ kind: 'ore', minutes: 5, gain: 20 * 60 * 5 });
    expect(L.catchComet(V, 1)).toMatchObject({ minutes: 25, gain: 20 * 60 * 25 });
    expect(L.catchComet(V, 0.5)).toMatchObject({ minutes: 15, gain: 20 * 60 * 15 });
    expect(V.frenzyUntil).toBe(0);
    expect(V.stats.comets).toBe(3);
    const T = state(); // no fleet: the 300 t floor
    expect(L.catchComet(T, 0.7)).toEqual({ kind: 'ore', gain: 300, minutes: 19 });
    expect(T.ore).toBe(300);
  });

  it('comet ore varies with the random value', () => {
    const gains = new Set();
    for (let i = 0; i <= 10; i++) gains.add(L.catchComet(state({ owned: { laser: 10 } }), i / 10).gain);
    expect(gains.size).toBe(11);
    expect(Math.max(...gains)).toBe(5 * Math.min(...gains));
  });

  it('both count toward the comet mission, and neither adds to the mine mission', () => {
    const S = state();
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'comet', target: 3, progress: 0, claimed: false },
      { type: 'mine', target: 1000, progress: 0, claimed: false },
      { type: 'tap', target: 5, progress: 0, claimed: false }] };
    L.catchComet(S, 0.9);
    L.catchSupplyShip(S, NOW);
    expect(S.daily.missions[0].progress).toBe(2);
    expect(S.daily.missions[1].progress).toBe(0);
    expect(S.total).toBe(300);
    expect(S.stats.comets).toBe(2);
  });
});

describe('supply drop', () => {
  const day1 = D(2026, 3, 10), day2 = D(2026, 3, 11), day4 = D(2026, 3, 13);

  describe('streak skins', () => {
    const day = (n) => D(2026, 3, 9 + n);
    const streakSkins = SKINS.filter((k) => k.streak !== undefined);

    it('there is one streak skin per milestone: 7, 14, 30, 60 and 100 days', () => {
      expect(STREAK_TIERS).toEqual([7, 14, 30, 60, 100]);
      expect(streakSkins.map((k) => k.streak)).toEqual([7, 14, 30, 60, 100]);
      expect(new Set(streakSkins.map((k) => k.slot)).size).toBe(3);        // they spread over rock, fleet and sky
      for (const k of streakSkins) expect(k.cost).toBeUndefined();         // never for sale
    });
    it('the flame colour steps at each milestone', () => {
      expect([0, 1, 6, 7, 13, 14, 29, 30, 59, 60, 99, 100, 500].map(L.streakTier)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    });
    it('a streak skin is owned once the best streak reaches its day, and stays owned', () => {
      const S = state();
      expect(L.owns_skin(S, 'sky_ember')).toBe(false);
      S.stats.best = 6; expect(L.owns_skin(S, 'sky_ember')).toBe(false);
      S.stats.best = 7; expect(L.owns_skin(S, 'sky_ember')).toBe(true);
      expect(L.owns_skin(S, 'fleet_afterburner')).toBe(false);
      S.streak = 0;                                                          // the streak broke; the best is still 7
      expect(L.owns_skin(S, 'sky_ember')).toBe(true);
    });
    it('cannot be bought, but can be worn once earned', () => {
      const S = state({ points: 50, power: 50 });
      expect(L.buySkin(S, 'sky_ember')).toBe(false);
      expect(L.wearSkin(S, 'sky', 'sky_ember')).toBe(false);                 // not earned yet
      S.stats.best = 7;
      expect(L.wearSkin(S, 'sky', 'sky_ember')).toBe(true);
      expect(L.wornSkin(S, 'sky').id).toBe('sky_ember');
      expect(S.spent).toBe(0);                                               // no points were spent
    });
    it('claiming the day that reaches a milestone reports the new skin, once', () => {
      const S = state({ streak: 6, lastSupply: '2026-03-15' });
      S.stats.best = 6;
      const r = L.claimSupply(S, day(7));
      expect(r.streak).toBe(7);
      expect(r.unlocked.map((k) => k.id)).toEqual(['sky_ember']);
      const next = L.claimSupply(S, day(8));
      expect(next.unlocked).toEqual([]);                                     // already earned
    });
    it('a restarted streak earns nothing new, and the next skin is the next milestone', () => {
      const S = state();
      S.stats.best = 20;                                                     // earned 7 and 14 before
      expect(L.nextStreakSkin(S).id).toBe('rock_cinder');
      S.streak = 20; S.lastSupply = '2026-03-01';
      const r = L.claimSupply(S, day(1));                                    // missed days: back to 1
      expect(r.streak).toBe(1);
      expect(r.unlocked).toEqual([]);
      expect(S.stats.best).toBe(20);
      S.stats.best = 100; expect(L.nextStreakSkin(S)).toBe(null);
    });
  });

  describe('weekly cycle', () => {
    const day = (n) => D(2026, 3, 9 + n); // day(1) = 10 March
    const cycleAfter = (claims) => { const S = state(); for (let i = 1; i <= claims; i++) L.claimSupply(S, day(i)); return S; };

    it('the seven squares restart every week while the streak keeps counting', () => {
      const S = state();
      // before day 1: nothing lit, day 1 is next
      expect(L.supplyCycle(S, day(1))).toEqual({ week: 1, filled: 0, nextDay: 1 });
      L.claimSupply(S, day(1));
      expect(L.supplyCycle(S, day(1))).toEqual({ week: 1, filled: 1, nextDay: null });   // claimed today
      for (let i = 2; i <= 7; i++) L.claimSupply(S, day(i));
      expect(S.streak).toBe(7);
      expect(L.supplyCycle(S, day(7))).toEqual({ week: 1, filled: 7, nextDay: null });   // a full week, shown complete today
      expect(L.supplyCycle(S, day(8))).toEqual({ week: 2, filled: 0, nextDay: 1 });      // the next day: a fresh week
      L.claimSupply(S, day(8));
      expect(S.streak).toBe(8);                                                            // the streak did not reset
      expect(L.supplyCycle(S, day(8))).toEqual({ week: 2, filled: 1, nextDay: null });
      for (let i = 9; i <= 14; i++) L.claimSupply(S, day(i));
      expect(L.supplyCycle(S, day(14))).toEqual({ week: 2, filled: 7, nextDay: null });
      expect(L.supplyCycle(S, day(15))).toEqual({ week: 3, filled: 0, nextDay: 1 });
    });

    it('missing a day starts over at week 1, day 1', () => {
      const S = cycleAfter(9);                                                             // day 9: week 2
      expect(L.supplyCycle(S, day(11))).toEqual({ week: 1, filled: 0, nextDay: 1 });       // skipped day 10
      expect(L.claimSupply(S, day(11)).streak).toBe(1);
    });

    it('day 7 of every week adds a 60 s x7 boost, the other days do not', () => {
      const S = state();
      for (let i = 1; i <= 6; i++) { const r = L.claimSupply(S, day(i)); expect(r.bonusSec).toBe(0); }
      expect(S.frenzyUntil).toBe(0);
      const r7 = L.claimSupply(S, day(7));
      expect(r7.bonusSec).toBe(60);
      expect(S.frenzyUntil).toBe(day(7).getTime() + 60000);
      expect(L.claimSupply(S, day(8)).bonusSec).toBe(0);
      for (let i = 9; i <= 13; i++) L.claimSupply(S, day(i));
      const r14 = L.claimSupply(S, day(14));
      expect(r14.bonusSec).toBe(60);                                                       // the second week's day 7 too
    });

    it('nobody gets a pay cut: after week 1 every drop pays the top rate', () => {
      const S = cycleAfter(7);
      expect(L.supplyReward(S, day(8))).toBe(L.supplyReward(state({ streak: 6, lastSupply: '2026-03-15' }), day(7))); // x2.5 both
      expect(L.supplyFactor(L.nextStreak(S, day(8)))).toBe(2.5);
    });
  });

  it('first claim starts a streak of 1 and pays x1', () => {
    const S = state();
    expect(L.canSupply(S, day1)).toBe(true);
    const r = L.claimSupply(S, day1);
    expect(r).toEqual({ reward: 600, streak: 1, bonusSec: 0, unlocked: [] });
    expect(S).toMatchObject({ streak: 1, lastSupply: '2026-03-10', ore: 600 });
    expect(S.stats.best).toBe(1);
  });

  it('cannot claim twice in one day', () => {
    const S = state();
    L.claimSupply(S, day1);
    expect(L.canSupply(S, D(2026, 3, 10))).toBe(false);
    expect(L.claimSupply(S, D(2026, 3, 10))).toBeNull();
    expect(S.ore).toBe(600);
  });

  it('claiming the next day continues the streak', () => {
    const S = state();
    L.claimSupply(S, day1);
    expect(L.nextStreak(S, day2)).toBe(2);
    expect(L.claimSupply(S, day2).streak).toBe(2);
    expect(S.stats.best).toBe(2);
  });

  it('a missed day restarts at 1, but best streak is kept', () => {
    const S = state();
    L.claimSupply(S, day1);
    L.claimSupply(S, day2);
    expect(L.nextStreak(S, day4)).toBe(1);
    expect(L.shownStreak(S, day4)).toBe(0);
    expect(L.claimSupply(S, day4).streak).toBe(1);
    expect(S.stats.best).toBe(2);
  });

  it('streak continues across a month and a year boundary', () => {
    const S = state({ streak: 5, lastSupply: '2026-12-31' });
    expect(L.nextStreak(S, D(2027, 1, 1))).toBe(6);
    const T = state({ streak: 5, lastSupply: '2026-02-28' });
    expect(L.nextStreak(T, D(2026, 3, 1))).toBe(6);
  });

  it('factor is 1 + 0.25 per day up to x2.5 on day 7 and beyond', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 30].map(L.supplyFactor)).toEqual([1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.5, 2.5]);
  });

  it('pays the larger of the floor and 15 minutes of output, scaled by the factor', () => {
    const S = state({ streak: 6, lastSupply: '2026-03-09' }); // day 7 -> x2.5, no fleet
    expect(L.supplyReward(S, day1)).toBe(1500);
    S.owned = { laser: 10 }; // 20 t/s: 20 * 60 * 15 * 2.5 = 45000
    expect(L.supplyReward(S, day1)).toBe(45000);
    const T = state({ owned: { laser: 10 } }); // day 1: 20*60*15 = 18000
    expect(L.supplyReward(T, day1)).toBe(18000);
  });

  it('ignores an active frenzy when paying', () => {
    const S = state({ owned: { laser: 10 }, frenzyUntil: NOW + 1e6 });
    expect(L.supplyReward(S, day1)).toBe(18000);
  });
});

describe('daily missions', () => {
  it('niceRound keeps two significant figures', () => {
    expect(L.niceRound(3000)).toBe(3000);
    expect(L.niceRound(48_765)).toBe(49_000);
    expect(L.niceRound(1_234_567)).toBe(1_200_000);
    expect(L.niceRound(99)).toBe(99);
    expect(L.niceRound(9.2)).toBe(10);
  });

  it('is deterministic for a fixed date', () => {
    const a = L.makeMissions('2026-01-15', 0);
    expect(L.makeMissions('2026-01-15', 0)).toEqual(a);
    expect(a).toEqual([
      { type: 'buy', target: 14, progress: 0, claimed: false },
      { type: 'mine', target: 3000, progress: 0, claimed: false },
      { type: 'tap', target: 150, progress: 0, claimed: false },
    ]);
    expect(L.hashStr('2026-01-15')).toBe(2183670930);
  });

  it('mine target scales with lifetime ore (4%, min 3000)', () => {
    const find = (m) => m.find((x) => x.type === 'mine').target;
    expect(find(L.makeMissions('2026-01-15', 0))).toBe(3000);
    expect(find(L.makeMissions('2026-01-15', 1_234_567))).toBe(49_000);
  });

  it('always gives three different types with targets in range', () => {
    const seen = new Set();
    for (let d = 1; d <= 28; d++) {
      const ms = L.makeMissions(L.dayKey(D(2026, 2, d)), 0);
      expect(ms).toHaveLength(3);
      expect(new Set(ms.map((m) => m.type)).size).toBe(3);
      for (const m of ms) {
        seen.add(m.type);
        if (m.type === 'tap') expect([150, 250, 400]).toContain(m.target);
        if (m.type === 'buy') expect(m.target).toBeGreaterThanOrEqual(8), expect(m.target).toBeLessThanOrEqual(20);
        if (m.type === 'comet') expect(m.target).toBeGreaterThanOrEqual(2), expect(m.target).toBeLessThanOrEqual(4);
        expect(m.progress).toBe(0);
        expect(m.claimed).toBe(false);
      }
    }
    expect(seen.size).toBe(4);
  });

  it('different days produce different sets', () => {
    const keys = new Set();
    for (let d = 1; d <= 20; d++) keys.add(JSON.stringify(L.makeMissions(L.dayKey(D(2026, 5, d)), 0)));
    expect(keys.size).toBeGreaterThan(5);
  });

  it('dayKey is zero padded local date', () => {
    expect(L.dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(L.prevDayKey(new Date(2026, 0, 1, 0, 1))).toBe('2025-12-31');
  });

  it('ensureDaily generates once per day and regenerates at a new day', () => {
    const S = state();
    expect(L.ensureDaily(S, D(2026, 1, 15))).toBe(true);
    expect(S.daily.day).toBe('2026-01-15');
    S.daily.missions[0].progress = 3;
    expect(L.ensureDaily(S, new Date(2026, 0, 15, 23, 59))).toBe(false);
    expect(S.daily.missions[0].progress).toBe(3);
    expect(L.ensureDaily(S, D(2026, 1, 16))).toBe(true);
    expect(S.daily.missions.every((m) => m.progress === 0 && !m.claimed)).toBe(true);
    expect(S.daily.chest).toBe(false);
  });

  it('progress is clamped at target and ignored once claimed', () => {
    const S = state();
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'tap', target: 3, progress: 2, claimed: false },
      { type: 'tap', target: 3, progress: 0, claimed: true },
      { type: 'buy', target: 3, progress: 0, claimed: false }] };
    L.addProg(S, 'tap', 5);
    expect(S.daily.missions.map((m) => m.progress)).toEqual([3, 0, 0]);
  });

  it('reward is 8 minutes of output, at least 400 t', () => {
    expect(L.missionReward(state())).toBe(400);
    expect(L.missionReward(state({ owned: { laser: 10 } }))).toBe(20 * 60 * 8);
    expect(L.missionReward(state({ owned: { laser: 10 }, frenzyUntil: NOW + 1e6 }))).toBe(20 * 60 * 8);
  });

  const withDone = (claimed) => {
    const S = state({ owned: { laser: 10 } });
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'tap', target: 3, progress: 3, claimed },
      { type: 'buy', target: 3, progress: 3, claimed },
      { type: 'comet', target: 3, progress: 3, claimed }] };
    return S;
  };

  it('claiming pays the reward as reward ore (no mine progress) and counts the mission', () => {
    const S = withDone(false);
    S.daily.missions.push();
    S.daily.missions[2] = { type: 'mine', target: 100000, progress: 0, claimed: false };
    expect(L.claimMission(S, 0)).toBe(9600);
    expect(S.stats.missions).toBe(1);
    expect(S.total).toBe(9600);
    expect(S.allTime).toBe(9600);
    expect(S.daily.missions[2].progress).toBe(0);
    expect(L.claimMission(S, 0)).toBe(0); // already claimed
    expect(S.stats.missions).toBe(1);
  });

  it('cannot claim an unfinished mission', () => {
    const S = withDone(false);
    S.daily.missions[0].progress = 2;
    expect(L.claimMission(S, 0)).toBe(0);
    expect(L.claimMission(S, 7)).toBe(0);
  });

  it('cache opens only after all three are claimed, pays 25 minutes and a 60 s frenzy', () => {
    const S = withDone(false);
    expect(L.claimChest(S, NOW)).toBe(0);
    for (let i = 0; i < 3; i++) L.claimMission(S, i);
    const before = S.ore;
    expect(L.claimChest(S, NOW)).toBe(20 * 60 * 25);
    expect(S.ore - before).toBe(30000);
    expect(S.frenzyUntil).toBe(NOW + 60000);
    expect(L.claimChest(S, NOW)).toBe(0); // only once
  });

  it('cache has a 2,500 t floor', () => {
    const S = state();
    S.daily = { day: 'x', chest: false, missions: [1, 2, 3].map(() => ({ type: 'tap', target: 1, progress: 1, claimed: true })) };
    expect(L.claimChest(S, NOW)).toBe(2500);
  });

  it('goalsReady flags a supply, a finished mission or an openable cache', () => {
    const date = D(2026, 3, 10);
    const S = state({ lastSupply: '2026-03-10' });
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'tap', target: 5, progress: 1, claimed: false },
      { type: 'buy', target: 5, progress: 1, claimed: false },
      { type: 'comet', target: 5, progress: 1, claimed: false }] };
    expect(L.goalsReady(S, date)).toBe(false);
    S.daily.missions[0].progress = 5;
    expect(L.goalsReady(S, date)).toBe(true);
    S.daily.missions.forEach((m) => { m.progress = m.target; m.claimed = true; });
    expect(L.goalsReady(S, date)).toBe(true); // cache
    S.daily.chest = true;
    expect(L.goalsReady(S, date)).toBe(false);
    S.lastSupply = '2026-03-09';
    expect(L.goalsReady(S, date)).toBe(true); // supply
  });

  it('describes each mission type', () => {
    expect(L.missionText({ type: 'tap', target: 1500 })).toBe('Tap the asteroid 1.50K times');
    expect(L.missionText({ type: 'mine', target: 49000 })).toBe('Mine 49.0K t of ore');
    expect(L.missionText({ type: 'buy', target: 12 })).toBe('Hire 12 vessels');
    expect(L.missionText({ type: 'comet', target: 3 })).toBe('Catch 3 comets or supply ships');
  });
});

describe('commendations', () => {
  const ORIGINAL = {
    t1: 100, t2: 1000, t3: 10000, t4: 100000, o1: 1000, o2: 1e6, o3: 1e9, o4: 1e12,
    f1: 10, f2: 50, f3: 150, f4: 400, k1: 3, k2: 5, k3: 7, u1: 3, u2: 6,
    r1: 1, r2: 5, r3: 10, c1: 1, c2: 25, c3: 100, m1: 3, m2: 30, m3: 100,
    s1: 3, s2: 7, s3: 30, p1: 100, p2: 10000, p3: 1e6,
  };
  const NEW_IDS = ACHS.filter((a) => !(a.id in ORIGINAL)).map((a) => a.id);

  // One probe per achievement: set the underlying stat to just below, then exactly at, the threshold.
  const setStat = (S, stat, v) => {
    switch (stat) {
      case 'taps': S.taps = v; break;
      case 'allTime': S.allTime = v; break;
      case 'heldOre': S.ore = v; break;
      case 'runs': S.runs = v; break;
      case 'power': S.power = v; break;
      case 'comets': S.stats.comets = v; break;
      case 'ships': S.stats.ships = v; S.stats.comets = v; break;
      case 'cometsOnly': S.stats.comets = v; S.stats.ships = 0; break;
      case 'missions': S.stats.missions = v; break;
      case 'chests': S.stats.chests = v; break;
      case 'best': S.stats.best = v; break;
      case 'drops': S.stats.drops = v; break;
      case 'capped': S.stats.capped = v; break;
      case 'night': S.stats.night = v; break;
      case 'bare': S.stats.bare = v; break;
      case 'bestRun': S.stats.bestRun = v; break;
      case 'overdrive': S.stats.overdrive = v; break;
      case 'retro': S.stats.retro = v; break;
      case 'fleet': case 'maxVessel': S.owned = { drone: v }; break;
      case 'kinds': S.owned = Object.fromEntries(GENS.slice(0, v).map((x) => [x.id, 1])); break;
      case 'upgrades': S.ups = Object.fromEntries(UPS.slice(0, v).map((x) => [x.id, true])); break;
      default: throw new Error(stat);
    }
  };

  it('keeps the original 32 commendations with the same thresholds and +1% bonus', () => {
    for (const [id, t] of Object.entries(ORIGINAL)) {
      const a = ACHS.find((x) => x.id === id);
      expect(a, id).toBeDefined();
      expect(a.t).toBe(t);
      expect(L.achBonus(a)).toBe(0.01);
      expect(a.secret).toBeUndefined();
    }
    expect(NEW_IDS).toHaveLength(40);
  });

  it('every commendation has a known group and a tier, and the new ones give +0.5%', () => {
    for (const a of ACHS) {
      expect(ACH_GROUPS, a.id).toContain(a.group);
      expect(a.tier, a.id).toBeGreaterThanOrEqual(1);
      expect(a.tier, a.id).toBeLessThanOrEqual(5);
      expect(a.t, a.id).toBeGreaterThan(0);
      expect(typeof L.statValue(state(), a.stat), a.id).toBe('number');
    }
    for (const id of NEW_IDS) expect(L.achBonus(ACHS.find((a) => a.id === id)), id).toBe(0.005);
  });

  describe('chains (one tile for Bronze, Silver, Gold...)', () => {
    it('puts every commendation in exactly one chain, giving 27 tiles', () => {
      const ids = L.CHAINS.flatMap((c) => c.steps.map((a) => a.id));
      expect(ids).toHaveLength(72);
      expect(new Set(ids).size).toBe(72);
      expect(L.CHAINS).toHaveLength(27);
      expect(new Set(L.CHAINS.map((c) => c.id)).size).toBe(27);
      for (const a of ACHS) expect(a.chain, a.id).toBeTruthy();
    });

    it('each chain is one goal measured one way, with rising thresholds and tiers', () => {
      for (const c of L.CHAINS) {
        expect(c.title, c.id).toBeTruthy();
        for (let i = 0; i < c.steps.length; i++) {
          expect(c.steps[i].stat, c.id).toBe(c.steps[0].stat);
          expect(c.steps[i].group, c.id).toBe(c.group);
          if (i) {
            expect(c.steps[i].t, c.id).toBeGreaterThan(c.steps[i - 1].t);
            expect(c.steps[i].tier, c.id).toBeGreaterThanOrEqual(c.steps[i - 1].tier);
          }
        }
      }
    });

    it('the long goals are chains and the nine secrets are single tiles', () => {
      const len = (id) => L.CHAINS.find((c) => c.id === id).steps.length;
      expect([len('taps'), len('ore'), len('fleet'), len('survey'), len('relocations')]).toEqual([4, 5, 5, 4, 4]);
      expect(L.CHAINS.filter((c) => c.secret).map((c) => c.id).sort()).toEqual(['barehands', 'eagleeye', 'hoard', 'nightowl', 'overdrive', 'retro', 'ringed', 'sleeper', 'spectrum']);
      expect(L.CHAINS.filter((c) => c.secret).every((c) => c.steps.length === 1)).toBe(true);
    });

    it('tracks the tiers earned and the one being worked on', () => {
      const taps = L.CHAINS.find((c) => c.id === 'taps');
      const S = state();
      expect(L.chainState(S, taps)).toMatchObject({ earnedCount: 0, total: 4, complete: false, last: null });
      expect(L.chainState(S, taps).next.id).toBe('t1');
      S.taps = 1500; L.checkAch(S);
      const st = L.chainState(S, taps);
      expect(st.earnedCount).toBe(2);
      expect(st.last.id).toBe('t2');
      expect(st.next.id).toBe('t3');
      S.taps = 1e6; L.checkAch(S);
      const done = L.chainState(S, taps);
      expect(done).toMatchObject({ earnedCount: 4, complete: true, next: null });
      expect(done.last.id).toBe('t4');
    });

    it('a secret chain is hidden until its tier is earned', () => {
      const hoard = L.CHAINS.find((c) => c.id === 'hoard'), taps = L.CHAINS.find((c) => c.id === 'taps');
      const S = state();
      expect(L.chainHidden(S, hoard)).toBe(true);
      expect(L.chainHidden(S, taps)).toBe(false);
      S.ore = 1e9; L.checkAch(S);
      expect(L.chainHidden(S, hoard)).toBe(false);
    });
  });

  it('has nine secret commendations', () => {
    expect(ACHS.filter((a) => a.secret).map((a) => a.id).sort()).toEqual(['br1', 'er1', 'h1', 'n1', 'ov1', 'rb1', 'rb2', 'rt1', 'z1']);
  });

  for (const a of ACHS.filter((x) => x.stat !== 'rate' && x.stat !== 'tapPower' && x.stat !== 'achs')) {
    it(`${a.name} unlocks at exactly ${a.t}`, () => {
      const S = state();
      setStat(S, a.stat, a.t - 1);
      expect(L.checkAch(S).map((x) => x.id)).not.toContain(a.id);
      setStat(S, a.stat, a.t);
      expect(L.checkAch(S).map((x) => x.id)).toContain(a.id);
      expect(S.ach[a.id]).toBe(true);
      expect(L.checkAch(S).map((x) => x.id)).not.toContain(a.id); // reported once
    });
  }

  for (const a of ACHS.filter((x) => x.stat === 'rate')) {
    it(`${a.name} unlocks at ${a.t} t/s (no frenzy)`, () => {
      const S = state({ owned: { drone: 1 }, frenzyUntil: NOW + 1e9 });
      // scale with a stack of collectors to land on each side of the threshold
      const probe = (n) => { S.owned = { collector: n }; return L.achValue(S, a); };
      let n = 1;
      while (probe(n) < a.t && n < 100000) n += n < 2000 ? 1 : 500;
      expect(probe(n)).toBeGreaterThanOrEqual(a.t);
      expect(probe(Math.max(0, n - (n < 2000 ? 1 : 500)))).toBeLessThan(a.t);
      S.owned = { collector: n };
      expect(L.checkAch(S).map((x) => x.id)).toContain(a.id);
    });
  }

  describe('single tap power', () => {
    const tapAch = ACHS.filter((a) => a.stat === 'tapPower');
    it('measures one tap without a frenzy', () => {
      const S = state({ frenzyUntil: NOW + 1e9 });
      expect(L.statValue(S, 'tapPower')).toBe(1);
      S.ups = { bits: true, plasma: true, hammer: true, pulse: true };
      expect(L.statValue(S, 'tapPower')).toBe(60);
    });
    it('Heavy Hand needs a tap worth 100 t', () => {
      const S = state({ ups: { bits: true, plasma: true, hammer: true, pulse: true } });
      expect(L.checkAch(S).map((x) => x.id)).not.toContain('tp1'); // 60 t
      S.power = 7; // 60 x 1.7 = 102
      expect(L.checkAch(S).map((x) => x.id)).toContain('tp1');
    });
    it('uplinks count, so a huge fleet makes huge taps', () => {
      const S = state({ owned: { collector: 1000 }, ups: { uplink: true, uplink2: true } });
      const got = L.checkAch(S).map((x) => x.id);
      for (const a of tapAch) expect(got).toContain(a.id);
    });
  });

  it('Collector, Curator and Archivist count every commendation earned, including each other', () => {
    const mark = (n) => Object.fromEntries(ACHS.filter((x) => x.stat !== 'achs').slice(-n).map((x) => [x.id, true]));
    const run = (n) => { const S = state(); S.ach = mark(n); return L.checkAch(S).map((x) => x.id); };
    expect(run(9)).toEqual([]);
    expect(run(10)).toEqual(['a1']);
    expect(run(23)).toEqual(['a1']);          // 23 + Collector = 24, one short of Curator
    expect(run(24)).toEqual(['a1', 'a2']);    // 24 + Collector = 25
    expect(run(43)).toEqual(['a1', 'a2', 'a3']);
  });

  it('"earn N commendations" can be met by commendations unlocked in the same check', () => {
    const S = state();
    S.ach = Object.fromEntries(ACHS.filter((x) => x.stat !== 'achs').slice(-9).map((x) => [x.id, true])); // 9 earned
    S.taps = 100; // unlocks First Strikes, which makes 10
    const got = L.checkAch(S).map((x) => x.id);
    expect(got).toContain('t1');
    expect(got).toContain('a1');
  });

  it('lifetime ore uses allTime, not the run total', () => {
    const S = state({ total: 0, allTime: 1000 });
    expect(L.checkAch(S).map((x) => x.id)).toContain('o1');
  });

  it('upgrade and vessel counts are per run (they fall after relocate)', () => {
    const S = state({ total: 1e6 });
    S.ups = Object.fromEntries(UPS.map((x) => [x.id, true]));
    L.checkAch(S);
    expect(S.ach.u2).toBe(true);
    L.relocate(S);
    expect(L.upCount(S)).toBe(0);
    expect(S.ach.u2).toBe(true); // earned ones persist
  });

  describe('bonus', () => {
    it('the original ones add exactly 1% each to output and taps', () => {
      const S = state({ owned: { laser: 10 } });
      expect(L.achMult(S)).toBe(1);
      S.ach = { t1: true, t2: true, t3: true };
      expect(L.achMult(S)).toBeCloseTo(1.03, 12);
      expect(L.ops(S)).toBeCloseTo(20 * 1.03, 9);
      expect(L.tapValue(S, NOW, 0)).toBeCloseTo(1.03, 9);
    });
    it('newer ones add 0.5% and the two kinds add up', () => {
      const S = state({ owned: { laser: 10 } });
      S.ach = { sh1: true };
      expect(L.achMult(S)).toBeCloseTo(1.005, 12);
      S.ach = { t1: true, sh1: true, d1: true };
      expect(L.achBonusTotal(S)).toBeCloseTo(0.02, 12);
      expect(L.ops(S)).toBeCloseTo(20 * 1.02, 9);
    });
    it('earning all 72 adds 32% + 20%', () => {
      const S = state();
      S.ach = Object.fromEntries(ACHS.map((a) => [a.id, true]));
      expect(L.achBonusTotal(S)).toBeCloseTo(0.32 + 0.2, 9);
    });
  });

  describe('one-time ore gift', () => {
    const byTier = (t) => ACHS.find((a) => a.tier === t);
    it('pays minutes of current output by tier, with a floor', () => {
      const S = state({ owned: { laser: 10 } }); // 20 t/s = 1,200 t/min
      expect(L.achGiftAmount(S, byTier(1))).toBe(3600);    // 3 min
      expect(L.achGiftAmount(S, byTier(2))).toBe(9600);    // 8 min
      expect(L.achGiftAmount(S, byTier(3))).toBe(24000);   // 20 min
      expect(L.achGiftAmount(S, byTier(4))).toBe(54000);   // 45 min
      expect(L.achGiftAmount(S, ACHS.find((a) => a.tier === 5))).toBe(54000); // tier 5 pays like tier 4
      const E = state();
      expect([1, 2, 3, 4].map((t) => L.achGiftAmount(E, byTier(t)))).toEqual([250, 600, 1500, 4000]);
    });
    it('is reward ore: counts toward totals, not the mine mission', () => {
      const S = state();
      S.daily = { day: 'x', chest: false, missions: [
        { type: 'mine', target: 100000, progress: 0, claimed: false },
        { type: 'tap', target: 5, progress: 0, claimed: false },
        { type: 'buy', target: 5, progress: 0, claimed: false }] };
      L.queueAchGift(S, byTier(1));
      expect(L.claimAchGifts(S, null)).toBe(250);
      expect(S.ore).toBe(250);
      expect(S.allTime).toBe(250);
      expect(S.daily.missions[0].progress).toBe(0);
    });
    it('waits to be claimed, at the amount set when earned', () => {
      const S = state({ owned: { laser: 10 } }), a = byTier(1), b = ACHS.find((x) => x.tier === 2 && x.chain !== a.chain);
      L.queueAchGift(S, a); L.queueAchGift(S, b);
      expect(S.ore).toBe(0);
      expect(L.pendingGifts(S)).toEqual({ count: 2, ore: 3600 + 9600 });
      S.owned.laser = 100; // output went up since; the gift does not change
      expect(L.claimAchGifts(S, a.chain)).toBe(3600);
      expect(L.pendingGifts(S)).toEqual({ count: 1, ore: 9600 });
      expect(L.claimAchGifts(S, null)).toBe(9600);
      expect(L.claimAchGifts(S, null)).toBe(0); // nothing left; claiming twice pays once
      expect(S.ore).toBe(3600 + 9600);
    });
    it('a waiting gift lights up the Goals tab', () => {
      const S = state(), d = new Date(2026, 0, 2);
      L.ensureDaily(S, d); S.lastSupply = L.dayKey(d);
      expect(L.goalsReady(S, d)).toBe(false);
      L.queueAchGift(S, byTier(1));
      expect(L.goalsReady(S, d)).toBe(true);
    });
    it('checkAch alone pays nothing (the game pays it when announcing)', () => {
      const S = state({ taps: 100 });
      L.checkAch(S);
      expect(S.ore).toBe(0);
    });
  });

  it('secret commendations are hidden until earned', () => {
    const h1 = ACHS.find((a) => a.id === 'h1'), t1 = ACHS.find((a) => a.id === 't1');
    const S = state();
    expect(L.isHidden(S, h1)).toBe(true);
    expect(L.isHidden(S, t1)).toBe(false);
    S.ore = 1e9; L.checkAch(S);
    expect(L.isHidden(S, h1)).toBe(false);
  });

  it('ranks by number of commendations', () => {
    expect(RANKS[0].min).toBe(0);
    expect([0, 4, 5, 11, 12, 19, 20, 31, 32, 44, 45, 57, 58, 65].map((n) => L.rankFor(n).name)).toEqual([
      'Rookie', 'Rookie', 'Prospector', 'Prospector', 'Miner', 'Miner', 'Foreman', 'Foreman', 'Baron', 'Baron', 'Tycoon', 'Tycoon', 'Legend', 'Legend']);
  });

  describe('new stats are counted', () => {
    it('supply ships and comets', () => {
      const S = state();
      L.catchSupplyShip(S, NOW); L.catchSupplyShip(S, NOW); L.catchComet(S, 0.5);
      expect(S.stats).toMatchObject({ comets: 3, ships: 2 });
      expect(L.statValue(S, 'cometsOnly')).toBe(1);
      expect(L.statValue(S, 'ships')).toBe(2);
    });
    it('supply drops and caches', () => {
      const S = state();
      L.claimSupply(S, D(2026, 3, 10)); L.claimSupply(S, D(2026, 3, 11));
      expect(S.stats.drops).toBe(2);
      S.daily = { day: 'x', chest: false, missions: [1, 2, 3].map(() => ({ type: 'tap', target: 1, progress: 1, claimed: true })) };
      L.claimChest(S, NOW);
      expect(S.stats.chests).toBe(1);
      L.claimChest(S, NOW); // only once
      expect(S.stats.chests).toBe(1);
    });
    it('returning after the offline limit', () => {
      const S = state({ owned: { laser: 10 } });
      L.applyOffline(S, 8 * 3600);
      expect(S.stats.capped).toBe(0);
      L.applyOffline(S, 8 * 3600 + 1);
      expect(S.stats.capped).toBe(1);
    });
  });
});

describe('secret commendation mechanics', () => {
  const at = (h) => new Date(2026, 0, 15, h, 30).getTime();

  it('Night Owl counts only taps made between 2:00 and 3:59 local time', () => {
    const S = state();
    for (const h of [0, 1, 4, 12, 23]) L.tap(S, at(h));
    expect(S.stats.night).toBe(0);
    for (const h of [2, 3]) L.tap(S, at(h));
    expect(S.stats.night).toBe(2);
  });

  it('Bare Hands counts relocating without a single upgrade installed', () => {
    const A = state({ total: 1e6 });
    L.relocate(A);
    expect(A.stats.bare).toBe(1);
    const B = state({ total: 1e6, ups: { bits: true } });
    L.relocate(B);
    expect(B.stats.bare).toBe(0);
    const C = state({ total: 5e5 }); // not enough for a survey point: refused, so nothing counts
    expect(L.relocate(C)).toBe(0);
    expect(C.stats.bare).toBe(0);
  });

  it('Overdrive counts stacking the boost above 100 seconds', () => {
    const S = state();
    for (let i = 0; i < 3; i++) L.catchSupplyShip(S, NOW); // 30, 60, 90 s
    expect(S.stats.overdrive).toBe(0);
    L.catchSupplyShip(S, NOW);                              // capped at 120 s
    expect(S.stats.overdrive).toBe(1);
  });

  it('Eagle Eye keeps the best run of catches without a miss', () => {
    const S = state();
    L.noteCatchRun(S, 1); L.noteCatchRun(S, 2); L.noteCatchRun(S, 3);
    expect(S.stats.bestRun).toBe(3);
    L.noteCatchRun(S, 1); // a miss reset the run; the best stays
    expect(S.stats.bestRun).toBe(3);
    for (let r = 1; r <= 5; r++) L.noteCatchRun(S, r);
    expect(S.stats.bestRun).toBe(5);
    expect(L.checkAch(S).map((a) => a.id)).toContain('er1');
  });
});

describe("the Captain's journal", () => {
  it('has 10 chapters with unique ids, and the first is always open', () => {
    expect(JOURNAL).toHaveLength(10);
    expect(new Set(JOURNAL.map((c) => c.id)).size).toBe(10);
    expect(L.journalCount(state())).toBe(1);
    for (const c of JOURNAL) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.text.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('chapters unlock with lifetime progress', () => {
    const S = state();
    const count = (patch) => { Object.assign(S, patch); return L.journalCount(S); };
    expect(count({})).toBe(1);
    expect(count({ allTime: 1000 })).toBe(2);
    expect(count({ stats: { ...S.stats, comets: 1 } })).toBe(3);
    expect(count({ allTime: 1e6 })).toBe(4);
    expect(count({ runs: 1 })).toBe(5);
    expect(count({ runs: 2 })).toBe(6);
    expect(count({ allTime: 1e8 })).toBe(7);
    expect(count({ allTime: 1e9 })).toBe(8);
    expect(count({ runs: 5 })).toBe(9);
    expect(count({ allTime: 1e12 })).toBe(10);
  });

  it('chapters open in order: a later goal met early does not open it', () => {
    // 1 trillion lifetime ore meets chapter 10's goal, but only 2 relocations' worth of earlier goals are met
    const S = state({ allTime: 1e12 });
    expect(L.journalCount(S)).toBe(2);                                   // chapter 3 (catch a flyer) is still closed
    expect(L.journalUnlocked(S).map((c) => c.id)).toEqual(['j1', 'j2']);
    S.stats.comets = 1; S.runs = 1;                                        // chapters 3 to 5 open
    expect(L.journalCount(S)).toBe(5);
    S.runs = 5;                                                            // 6 needs 2 relocations, 9 needs 5: everything opens
    expect(L.journalCount(S)).toBe(10);
  });

  it('a locked chapter says what it is waiting for', () => {
    const S = state({ allTime: 1e12 });                                    // chapter 3 is the first locked one
    expect(L.journalLockedReq(S, 2)).toBe(JOURNAL[2].req);                  // its own goal is not met yet
    expect(L.journalLockedReq(S, 9)).toBe('Unlocks after chapter 3.');      // goal met, but blocked by chapter 3
    expect(L.journalLockedReq(S, 8)).toBe(JOURNAL[8].req);                  // chapter 9 still needs 5 relocations
  });

  it('keeps chapters unlocked after relocating', () => {
    const S = state({ allTime: 5e6, total: 5e6 });
    const before = L.journalCount(S);
    L.relocate(S);
    expect(L.journalCount(S)).toBeGreaterThanOrEqual(before);
  });

  it('hints at the secrets without ever naming one', () => {
    const story = JOURNAL.flatMap((c) => [c.title, ...c.text]).join(' ').toLowerCase();
    for (const a of ACHS.filter((x) => x.secret)) expect(story.includes(a.name.toLowerCase()), a.name).toBe(false);
  });

  it('every chapter that needs something says what', () => {
    for (const c of JOURNAL.slice(1)) expect(c.req.length, c.id).toBeGreaterThan(0);
  });
});

describe('late-game upgrades', () => {
  it('has 15 upgrades: the original nine, then six boosts that start where those end', () => {
    expect(UPS.slice(0, 9).map((x) => x.id)).toEqual(['bits', 'tune1', 'uplink', 'plasma', 'tune2', 'hammer', 'uplink2', 'tune3', 'pulse']);
    const late = UPS.slice(9);
    expect(late.map((x) => x.id)).toEqual(['tune4', 'uplink3', 'tune5', 'singular', 'tune6', 'tune7']);
    expect(late.every((x) => x.cost > UPS[8].cost)).toBe(true);
    const costs = late.map((x) => x.cost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
  });
  it('the new boosts do what they say', () => {
    expect(L.tapValue(state({ ups: { uplink3: true } }), NOW, 1000)).toBeCloseTo(1 + 250, 9);
    expect(L.tapValue(state({ ups: { singular: true } }), NOW, 0)).toBeCloseTo(10, 9);
    expect(L.prodMult(state({ ups: { tune4: true, tune5: true } }))).toBeCloseTo(5, 9);
    expect(L.prodMult(state({ ups: { tune6: true, tune7: true } }))).toBeCloseTo(12, 9);
  });
  it('the list is sorted by cost, cheapest first', () => {
    const S = state({ total: 1e13 });
    const costs = L.visibleUps(S).map((x) => x.cost);
    expect(costs.length).toBeGreaterThan(5);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
  });
  it('the next upgrade is the cheapest one not listed yet, with the ore that reveals it', () => {
    expect(L.nextUpgrade(state({ total: 0 }))).toMatchObject({ up: { id: 'bits' }, ore: 30 });
    expect(L.nextUpgrade(state({ total: 3e9 })).up.id).toBe('tune4');
    expect(L.nextUpgrade(state({ total: 1e30 }))).toBeNull();
  });
  it('the Upgrades commendations are spread across the list', () => {
    const S = state();
    for (const [n, id] of [[3, 'u1'], [6, 'u2'], [10, 'u3'], [UPS.length, 'u4']]) {
      S.ups = Object.fromEntries(UPS.slice(0, n - 1).map((x) => [x.id, true]));
      L.checkAch(S); expect(!!S.ach[id], id + ' one short').toBe(false);
      S.ups = Object.fromEntries(UPS.slice(0, n).map((x) => [x.id, true]));
      L.checkAch(S); expect(S.ach[id], id).toBe(true);
    }
  });
});

describe('weekly missions', () => {
  const D = (y, m, d) => new Date(y, m - 1, d, 12);   // 2026-11-02 is a Monday
  const weekly = (allTime = 1e6) => { const S = L.fresh(0); S.allTime = allTime; L.ensureDaily(S, D(2026, 11, 4)); L.ensureWeekly(S, D(2026, 11, 4)); return S; };
  it('a week runs Monday to Sunday and ends at the next Monday midnight', () => {
    for (const day of [2, 3, 4, 5, 6, 7, 8]) {
      expect(L.weekKey(D(2026, 11, day)), 'Nov ' + day).toBe('2026-11-02');
      expect(L.weekEndsAt(D(2026, 11, day)), 'Nov ' + day).toBe(new Date(2026, 10, 9).getTime());
    }
    expect(L.weekKey(D(2026, 11, 9))).toBe('2026-11-09');
    expect(L.weekKey(D(2026, 11, 1))).toBe('2026-10-26');   // Sunday belongs to the week before
  });
  it('makes three different missions, the same ones for the same week', () => {
    const a = L.makeWeekly('2026-11-02', 1e6), b = L.makeWeekly('2026-11-02', 1e6);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
    expect(new Set(a.map((m) => m.type)).size).toBe(3);
    expect(a.every((m) => L.WEEKLY_TYPES.includes(m.type) && m.target > 0 && m.progress === 0 && !m.claimed)).toBe(true);
    expect(L.makeWeekly('2026-11-09', 1e6)).not.toEqual(a);
  });
  it('goals are bigger than the daily ones', () => {
    const targets = {};
    for (let w = 0; w < 40; w++) for (const m of L.makeWeekly('2026-' + String(1 + (w % 12)).padStart(2, '0') + '-' + String(1 + w % 27).padStart(2, '0'), 1e6)) targets[m.type] = Math.min(targets[m.type] || Infinity, m.target);
    expect(targets.tap).toBeGreaterThanOrEqual(1050);   // 7 x the smallest daily tap goal
    expect(targets.buy).toBeGreaterThanOrEqual(60);
    expect(targets.comet).toBeGreaterThanOrEqual(12);
    expect(targets.daily).toBeGreaterThanOrEqual(10);
    expect(targets.mine).toBeGreaterThanOrEqual(30000);
  });
  it('a new week replaces the missions; the same week keeps them', () => {
    const S = weekly();
    S.weekly.missions[0].progress = 1;
    expect(L.ensureWeekly(S, D(2026, 11, 8))).toBe(false);     // still the same week (Sunday)
    expect(S.weekly.missions[0].progress).toBe(1);
    expect(L.ensureWeekly(S, D(2026, 11, 9))).toBe(true);      // Monday
    expect(S.weekly.week).toBe('2026-11-09');
    expect(S.weekly.missions.every((m) => m.progress === 0)).toBe(true);
  });
  it('progress counts toward daily and weekly missions together', () => {
    const S = weekly();
    S.daily.missions = [{ type: 'tap', target: 100, progress: 0, claimed: false }, { type: 'mine', target: 100, progress: 0, claimed: false }, { type: 'buy', target: 100, progress: 0, claimed: false }];
    S.weekly.missions = [{ type: 'tap', target: 1000, progress: 0, claimed: false }, { type: 'comet', target: 12, progress: 0, claimed: false }, { type: 'buy', target: 60, progress: 0, claimed: false }];
    L.tap(S, NOW);
    expect(S.daily.missions[0].progress).toBe(1);
    expect(S.weekly.missions[0].progress).toBe(1);
    L.addProg(S, 'comet', 2);
    expect(S.weekly.missions[1].progress).toBe(2);
    L.addProg(S, 'buy', 5);
    expect(S.daily.missions[2].progress).toBe(5); expect(S.weekly.missions[2].progress).toBe(5);
    S.weekly.missions[0].claimed = true;
    L.addProg(S, 'tap', 5);
    expect(S.weekly.missions[0].progress).toBe(1);   // claimed ones stop counting
  });
  it('claiming a daily mission counts toward a weekly "daily missions" goal', () => {
    const S = weekly();
    S.daily.missions[0] = { type: 'tap', target: 5, progress: 5, claimed: false };
    S.weekly.missions[0] = { type: 'daily', target: 10, progress: 0, claimed: false };
    expect(L.claimMission(S, 0)).toBeGreaterThan(0);
    expect(S.weekly.missions[0].progress).toBe(1);
  });
  it('claims once, pays about an hour of output, and does not count as a daily mission', () => {
    const S = weekly(); S.owned = { laser: 10 };       // 20 t/s
    S.weekly.missions[1] = { type: 'tap', target: 10, progress: 10, claimed: false };
    expect(L.weeklyReward(S)).toBe(20 * 3600);
    const missionsBefore = S.stats.missions, oreBefore = S.ore;
    expect(L.claimWeekly(S, 1)).toBe(20 * 3600);
    expect(S.ore).toBe(oreBefore + 20 * 3600);
    expect(S.stats.missions).toBe(missionsBefore);     // the "Complete N daily missions" commendations are for daily ones
    expect(L.claimWeekly(S, 1)).toBe(0);               // already claimed
    S.weekly.missions[0].progress = 0;
    expect(L.claimWeekly(S, 0)).toBe(0);               // not finished
    expect(L.claimWeekly(S, 9)).toBe(0);
    expect(L.claimWeekly(L.fresh(0), 0)).toBe(0);      // no weekly set yet
  });
  it('the reward has a floor for a new player', () => {
    expect(L.weeklyReward(L.fresh(0))).toBe(5000);
  });
  it('a finished weekly mission lights up Goals', () => {
    const S = weekly(), d = D(2026, 11, 4);
    S.lastSupply = L.dayKey(d); S.daily.chest = true;
    expect(L.goalsReady(S, d)).toBe(false);
    S.weekly.missions[2].progress = S.weekly.missions[2].target;
    expect(L.goalsReady(S, d)).toBe(true);
    S.weekly.missions[2].claimed = true;
    expect(L.goalsReady(S, d)).toBe(false);
  });
  describe('swapping', () => {
    const fresh = () => { const S = L.fresh(0); S.allTime = 1e6; L.ensureWeekly(S, D(2026, 11, 4)); return S; };
    it('replaces the mission with a kind that is not on the list, so the three stay different', () => {
      const S = fresh(), before = S.weekly.missions.map((m) => m.type);
      const m = L.swapWeekly(S, 1);
      expect(before).not.toContain(m.type);
      expect(S.weekly.missions[1]).toEqual(m);
      expect(m).toMatchObject({ progress: 0, claimed: false });
      expect(new Set(S.weekly.missions.map((x) => x.type)).size).toBe(3);
      expect(S.weekly.missions[0].type).toBe(before[0]);
      expect(S.weekly.missions[2].type).toBe(before[2]);
      expect(S.weekly.swaps).toBe(1);
    });
    it('the same swap always gives the same mission', () => {
      expect(L.swapWeekly(fresh(), 0)).toEqual(L.swapWeekly(fresh(), 0));
    });
    it('cannot swap a finished or claimed mission, or one that is not there', () => {
      const S = fresh();
      S.weekly.missions[0].progress = S.weekly.missions[0].target;
      expect(L.canSwapWeekly(S, 0)).toBe(false); expect(L.swapWeekly(S, 0)).toBeNull();
      S.weekly.missions[1].claimed = true;
      expect(L.canSwapWeekly(S, 1)).toBe(false);
      expect(L.canSwapWeekly(S, 2)).toBe(true);
      expect(L.canSwapWeekly(S, 9)).toBe(false);
      expect(L.canSwapWeekly(L.fresh(0), 0)).toBe(false);
      expect(S.weekly.swaps).toBe(0);
    });
    it('the first swap of the week is free, later ones are not unless ads are removed', () => {
      const S = fresh();
      expect(L.swapIsFreeWeekly(S)).toBe(true);
      L.swapWeekly(S, 0);
      expect(L.swapIsFreeWeekly(S)).toBe(false);
      S.iap.removeAds = true;
      expect(L.swapIsFreeWeekly(S)).toBe(true);
    });
    it('is separate from the daily swap, and a new week starts with a free one again', () => {
      const S = fresh(); L.ensureDaily(S, D(2026, 11, 4));
      L.swapWeekly(S, 0);
      expect(L.swapIsFree(S)).toBe(true);              // the daily swap is untouched
      L.ensureWeekly(S, D(2026, 11, 9));
      expect(S.weekly.swaps).toBe(0);
      expect(L.swapIsFreeWeekly(S)).toBe(true);
    });
  });
  it('describes the daily-missions goal', () => {
    expect(L.missionText({ type: 'daily', target: 12 })).toBe('Complete 12 daily missions');
  });
});

describe('swapping a daily mission', () => {
  const daily = (extra = {}) => {
    const S = L.fresh(0); S.allTime = 1e6;
    L.ensureDaily(S, new Date(2026, 10, 2));
    return Object.assign(S, extra);
  };
  it('replaces the mission with the type that is not on the list, so the three stay different', () => {
    const S = daily(), before = S.daily.missions.map((m) => m.type);
    const spare = ['tap', 'mine', 'buy', 'comet'].find((t) => !before.includes(t));
    const m = L.swapMission(S, 1);
    expect(m.type).toBe(spare);
    expect(S.daily.missions[1]).toEqual(m);
    expect(m).toMatchObject({ progress: 0, claimed: false });
    expect(new Set(S.daily.missions.map((x) => x.type)).size).toBe(3);
    expect(S.daily.missions[0].type).toBe(before[0]); // the others are untouched
    expect(S.daily.missions[2].type).toBe(before[2]);
  });
  it('the same swap always gives the same mission, and the next swap differs from it', () => {
    const a = daily(), b = daily();
    expect(L.swapMission(a, 0)).toEqual(L.swapMission(b, 0));
    expect(a.daily.swaps).toBe(1);
    const again = L.swapMission(a, 0);
    expect(again.type).not.toBe(a.daily.missions[1].type);
  });
  it('cannot swap a finished or claimed mission, or one that does not exist', () => {
    const S = daily();
    S.daily.missions[0].progress = S.daily.missions[0].target;
    expect(L.canSwap(S, 0)).toBe(false); expect(L.swapMission(S, 0)).toBeNull();
    S.daily.missions[1].claimed = true;
    expect(L.canSwap(S, 1)).toBe(false);
    expect(L.canSwap(S, 2)).toBe(true);
    expect(L.canSwap(S, 7)).toBe(false);
    expect(L.canSwap(L.fresh(0), 0)).toBe(false); // no missions yet
    expect(S.daily.swaps).toBe(0);                // nothing was spent
  });
  it('the first swap of the day is free, later ones are not unless ads are removed', () => {
    const S = daily();
    expect(L.swapIsFree(S)).toBe(true);
    L.swapMission(S, 0);
    expect(L.swapIsFree(S)).toBe(false);
    S.iap.removeAds = true;
    expect(L.swapIsFree(S)).toBe(true);
  });
  it('a new day starts with a free swap again', () => {
    const S = daily();
    L.swapMission(S, 0);
    L.ensureDaily(S, new Date(2026, 10, 3));
    expect(S.daily.swaps).toBe(0);
    expect(L.swapIsFree(S)).toBe(true);
  });
});

describe('weekly events', () => {
  const D = (y, m, d) => new Date(y, m - 1, d, 12); // 2026-10-31 is a Saturday
  it('the meteor weekend runs Saturday and Sunday and ends at Monday midnight', () => {
    const sat = L.activeEvent(D(2026, 10, 31)), sun = L.activeEvent(D(2026, 11, 1));
    expect(sat.id).toBe('meteor'); expect(sun.id).toBe('meteor');
    expect(sat.endsAt).toBe(new Date(2026, 10, 2).getTime());
    expect(sun.endsAt).toBe(sat.endsAt);
  });
  it('rich comets is Wednesday only', () => {
    const wed = L.activeEvent(D(2026, 11, 4));
    expect(wed.id).toBe('rich');
    expect(wed.endsAt).toBe(new Date(2026, 10, 5).getTime());
    expect(L.activeEvent(D(2026, 11, 2))).toBeNull(); // Monday
    expect(L.activeEvent(D(2026, 11, 5))).toBeNull(); // Thursday
  });
  it('the next event is the one that starts after today, never the one already running', () => {
    expect(L.nextEvent(D(2026, 10, 31)).id).toBe('rich');            // Saturday: next is Wednesday
    expect(L.nextEvent(D(2026, 11, 1)).startsAt).toBe(new Date(2026, 10, 4).getTime()); // Sunday
    expect(L.nextEvent(D(2026, 11, 2)).id).toBe('rich');             // Monday
    expect(L.nextEvent(D(2026, 11, 4)).id).toBe('meteor');           // Wednesday: next is the weekend
    expect(L.nextEvent(D(2026, 11, 5)).id).toBe('meteor');           // Thursday
  });
  it('rates and comet pay follow the event, and are 1 otherwise', () => {
    expect(L.flyerRate(D(2026, 10, 31))).toBe(2); expect(L.cometMult(D(2026, 10, 31))).toBe(1);
    expect(L.flyerRate(D(2026, 11, 4))).toBe(1);  expect(L.cometMult(D(2026, 11, 4))).toBe(2);
    expect(L.flyerRate(D(2026, 11, 2))).toBe(1);  expect(L.cometMult(D(2026, 11, 2))).toBe(1);
  });
  it('a faster flyer rate shortens the delay, and a comet pays its multiple', () => {
    expect(L.cometDelayMs(false, 0, 2)).toBe(20000);
    expect(L.cometDelayMs(true, 1, 2)).toBe(55000);
    const V = L.fresh(0); V.owned = { laser: 10 }; // 20 t/s
    expect(L.catchComet(V, 0.5, 2).gain).toBe(20 * 60 * 15 * 2);
  });
});

describe('play statistics', () => {
  it('counts time played and keeps the highest output', () => {
    const S = L.fresh(0); S.owned = { laser: 10 };
    L.trackPlay(S, 0.25); L.trackPlay(S, 0.25);
    expect(S.stats.played).toBe(0.5);
    expect(S.stats.peak).toBe(20);
    S.owned = { laser: 1 };
    L.trackPlay(S, 1);
    expect(S.stats.peak).toBe(20);   // does not go back down
    expect(S.stats.played).toBe(1.5);
    L.trackPlay(S, -3);
    expect(S.stats.played).toBe(1.5); // never negative
  });
});

describe('number formatting', () => {
  it('percentages: plain below 1,000%, abbreviated above', () => {
    expect(L.fmtPct(0.01)).toBe('1%');
    expect(L.fmtPct(0.005)).toBe('0.5%');
    expect(L.fmtPct(0.517)).toBe('51.7%');
    expect(L.fmtPct(9.994, 0)).toBe('999%');
    expect(L.fmtPct(153.92, 0)).toBe('15.4K%');
    expect(L.fmtPct(1.5e5)).toBe('15.0M%');
  });
  it('small numbers', () => {
    expect(L.fmt(0)).toBe('0');
    expect(L.fmt(0.04)).toBe('0');
    expect(L.fmt(0.1)).toBe('0.1');
    expect(L.fmt(15)).toBe('15');
    expect(L.fmt(15.26)).toBe('15.3');
    expect(L.fmt(99.94)).toBe('99.9');
    expect(L.fmt(100.4)).toBe('100');
    expect(L.fmt(999)).toBe('999');
    expect(L.fmt(-5)).toBe('0');
  });

  it('999.5 rolls over to 1.00K', () => {
    expect(L.fmt(999.4)).toBe('999');
    expect(L.fmt(999.5)).toBe('1.00K');
  });

  it('suffix precision: 2 decimals under 10, 1 under 100, none from 100', () => {
    expect(L.fmt(1234)).toBe('1.23K');
    expect(L.fmt(15_400_000)).toBe('15.4M');
    expect(L.fmt(812e9)).toBe('812B');
    expect(L.fmt(1e6)).toBe('1.00M');
    expect(L.fmt(9.99e6)).toBe('9.99M');
  });

  it('rounding up to 1000 rolls into the next suffix', () => {
    expect(L.fmt(999_999)).toBe('1.00M');
    expect(L.fmt(999_999_999)).toBe('1.00B');
    expect(L.fmt(999_900)).toBe('1.00M');
    expect(L.fmt(999_400)).toBe('999K');
  });

  it('uses every suffix up to Dc, then exponent form', () => {
    const cases = [[1e3, 'K'], [1e6, 'M'], [1e9, 'B'], [1e12, 'T'], [1e15, 'Qa'], [1e18, 'Qi'],
      [1e21, 'Sx'], [1e24, 'Sp'], [1e27, 'Oc'], [1e30, 'No'], [1e33, 'Dc']];
    for (const [n, s] of cases) expect(L.fmt(n)).toBe('1.00' + s);
    expect(L.fmt(1e15)).toBe('1.00Qa');
    expect(L.fmt(1e36)).toBe('1.00e36');
    expect(L.fmt(1e40)).toBe('1.00e40');
    expect(L.fmt(1.5e100)).toBe('1.50e100');
  });

  it('999.9 Dc falls through to exponent form instead of overflowing the suffix list', () => {
    expect(L.fmt(999_999e30)).toBe('1.00e36');
  });

  it('non-finite values', () => {
    expect(L.fmt(Infinity)).toBe('∞');
    expect(L.fmt(NaN)).toBe('∞');
  });

  it('ore readout shows whole tonnes below 1,000', () => {
    expect(L.fmtOre(0)).toBe('0');
    expect(L.fmtOre(0.99)).toBe('0');
    expect(L.fmtOre(15.9)).toBe('15');
    expect(L.fmtOre(999.99)).toBe('999');
    expect(L.fmtOre(1000)).toBe('1.00K');
    expect(L.fmtOre(1.5e6)).toBe('1.50M');
  });

  it('durations', () => {
    expect(L.fmtDur(10)).toBe('1 m');
    expect(L.fmtDur(150)).toBe('2 m');
    expect(L.fmtDur(3 * 3600 + 12 * 60 + 5)).toBe('3 h 12 m');
    expect(L.fmtDur(3600)).toBe('1 h 0 m');
  });
});

describe('SIPHON state', () => {
  it('fresh state has rival share 0 and siphonCuts 0', () => {
    const S = L.fresh(0);
    expect(S.rival).toEqual({ share: 0 });
    expect(S.stats.siphonCuts).toBe(0);
  });
});

describe('SIPHON', () => {
  const unlocked = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 40, laser: 30 }; return S; };

  it('does nothing before the first relocation, and costs nothing at share 0', () => {
    const S = L.fresh(0); S.rival.share = 0.3;
    expect(L.rivalActive(S)).toBe(false);
    expect(L.rivalMult(S)).toBe(1);
    expect(L.rivalMult(unlocked())).toBe(1);
  });

  it('trims output and taps by share / 3, so at most 10%', () => {
    const S = unlocked(), clean = L.ops(S), cleanTap = L.tapValue(S, 0, 0);
    S.rival.share = 0.3;
    expect(L.rivalMult(S)).toBeCloseTo(0.9, 10);
    expect(L.ops(S)).toBeCloseTo(clean * 0.9, 6);
    expect(L.tapValue(S, 0, 0)).toBeCloseTo(cleanTap * 0.9, 6);
    S.rival.share = 0.14;
    expect(L.rivalMult(S)).toBeCloseTo(1 - 0.14 / 3, 10);
  });

  it('grows one point per ten minutes of active play and stops at the cap', () => {
    const S = unlocked();
    L.growRival(S, 600);
    expect(S.rival.share).toBeCloseTo(0.01, 10);
    for (let i = 0; i < 100; i++) L.growRival(S, 60); // another 6000 s
    expect(S.rival.share).toBeCloseTo(0.11, 8);
    L.growRival(S, 1e9);
    expect(S.rival.share).toBe(0.3);
  });

  it('does not grow before the first relocation or for no time', () => {
    const early = L.fresh(0); L.growRival(early, 6000);
    expect(early.rival.share).toBe(0);
    const S = unlocked(); L.growRival(S, 0); L.growRival(S, -5);
    expect(S.rival.share).toBe(0);
  });

  it('hiring security cuts 5 points for 15 minutes of output, and counts', () => {
    const S = unlocked(); S.rival.share = 0.2; S.ore = 1e12;
    const cost = L.securityCost(S);
    expect(cost).toBeGreaterThanOrEqual(300);
    const r = L.hireSecurity(S);
    expect(r).toMatchObject({ ok: true, cost, cut: 0.05 });
    expect(S.rival.share).toBeCloseTo(0.15, 10);
    expect(S.ore).toBe(1e12 - cost);
    expect(S.stats.siphonCuts).toBe(1);
  });

  it('refuses to hire security without the ore, at share 0 or before the first relocation', () => {
    const poor = unlocked(); poor.rival.share = 0.2; poor.ore = 0;
    expect(L.hireSecurity(poor).ok).toBe(false);
    expect(poor.rival.share).toBe(0.2);
    const clean = unlocked(); clean.ore = 1e12;
    expect(L.hireSecurity(clean).ok).toBe(false);
    expect(clean.ore).toBe(1e12);
    const early = L.fresh(0); early.rival.share = 0.2; early.ore = 1e12;
    expect(L.hireSecurity(early).ok).toBe(false);
    expect(early.ore).toBe(1e12);
  });

  it('never cuts below 0', () => {
    const S = unlocked(); S.rival.share = 0.02; S.ore = 1e12;
    expect(L.hireSecurity(S)).toMatchObject({ ok: true, cut: 0.02 });
    expect(S.rival.share).toBe(0);
  });

  it('is reset by relocating', () => {
    const S = unlocked(); S.rival.share = 0.25; S.total = 5e6;
    expect(L.relocate(S)).toBeGreaterThan(0);
    expect(S.rival.share).toBe(0);
  });
});

describe('contested sector trips', () => {
  const HOUR = 3600 * 1000;
  const fleet = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 40, laser: 30 }; return S; };
  const pick = (over = {}) => ({ trip: 'sweep', risky: false, bias: 'balanced', contested: true, ...over });
  const sweep = () => L.tripById('sweep');

  it('pay 75% of the open-space reward in ore and data', () => {
    const S = fleet(), open = L.tripReward(S, sweep(), false, 'balanced'), c = L.tripReward(S, sweep(), false, 'balanced', true);
    expect(c.ore).toBe(Math.round(L.minutesOfOre(S, 26, 400) * 0.75));
    expect(c.data).toBe(Math.max(1, Math.round(5 * 0.75)));
    expect(c.ore).toBeLessThan(open.ore);
    expect(L.tripReward(S, sweep(), false, 'balanced', false)).toEqual(open);
  });

  it('are stored on the trip, and default to open space', () => {
    const a = fleet(); L.startTrip(a, pick(), 0, 0.9);
    expect(a.expedition.contested).toBe(true);
    const b = fleet(); L.startTrip(b, { trip: 'sweep', risky: false, bias: 'balanced' }, 0, 0.9);
    expect(b.expedition.contested).toBe(false);
  });

  it('cut SIPHON by 6 points when safe and 10 when risky, on collect', () => {
    const safe = fleet(); safe.rival.share = 0.2; L.startTrip(safe, pick(), 0, 0.9);
    const r = L.collectTrip(safe, 4 * HOUR);
    expect(r.cut).toBeCloseTo(0.06, 10);
    expect(safe.rival.share).toBeCloseTo(0.14, 10);
    expect(safe.stats.siphonCuts).toBe(1);
    const risky = fleet(); risky.rival.share = 0.2; L.startTrip(risky, pick({ risky: true }), 0, 0.9);
    expect(L.collectTrip(risky, 4 * HOUR).cut).toBeCloseTo(0.10, 10);
    expect(risky.rival.share).toBeCloseTo(0.10, 10);
  });

  it('cut nothing when the crew is lost, and pay nothing', () => {
    const S = fleet(); S.rival.share = 0.2; L.startTrip(S, pick({ risky: true }), 0, 0.1);
    const r = L.collectTrip(S, 4 * HOUR);
    expect(r).toMatchObject({ ore: 0, data: 0, lost: true, cut: 0 });
    expect(S.rival.share).toBe(0.2);
    expect(S.stats.siphonCuts).toBe(0);
  });

  it('cut once, even if collected twice, and never below 0', () => {
    const S = fleet(); S.rival.share = 0.04; L.startTrip(S, pick(), 0, 0.9);
    expect(L.collectTrip(S, 4 * HOUR).cut).toBeCloseTo(0.04, 10);
    expect(S.rival.share).toBe(0);
    expect(L.collectTrip(S, 5 * HOUR)).toBeNull();
    expect(S.stats.siphonCuts).toBe(1);
  });

  it('count no cut when SIPHON holds nothing', () => {
    const S = fleet(); L.startTrip(S, pick(), 0, 0.9);
    expect(L.collectTrip(S, 4 * HOUR).cut).toBe(0);
    expect(S.stats.siphonCuts).toBe(0);
  });

  it('leave open-space trips alone', () => {
    const S = fleet(); S.rival.share = 0.2; L.startTrip(S, pick({ contested: false }), 0, 0.9);
    expect(L.collectTrip(S, 4 * HOUR).cut).toBe(0);
    expect(S.rival.share).toBe(0.2);
  });

  it('bank at the reduced reward when you relocate, with the share reset and never negative', () => {
    const S = fleet(); S.rival.share = 0.2; L.startTrip(S, pick(), 0, 0.9); S.total = 5e6;
    const expected = L.tripReward(S, sweep(), false, 'balanced', true);
    const r = L.relocateNow(S, 4 * HOUR);
    expect(r.trip).toMatchObject({ ore: expected.ore, data: expected.data, cut: 0 });
    expect(S.rival.share).toBe(0);
  });
});

describe('SIPHON balance', () => {
  const rich = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 60, laser: 50, tug: 40, barge: 30, refinery: 20, foundry: 15, collector: 10 }; return S; };

  it('with no counter-moves the loss never passes 10%, however long you play', () => {
    const S = rich();
    for (let i = 0; i < 24 * 60; i++) L.growRival(S, 60); // a full day of live play
    expect(S.rival.share).toBe(0.3);
    expect(1 - L.rivalMult(S)).toBeCloseTo(0.1, 10);
    expect(L.ops(S)).toBeGreaterThanOrEqual(L.ops({ ...S, rival: { share: 0 } }) * 0.9 - 1e-6);
  });

  it('an hour of play and one safe contested trip a day keeps the average loss under 3%', () => {
    const S = rich(), HOUR = 3600 * 1000;
    let total = 0, ticks = 0;
    for (let day = 0; day < 14; day++) {
      for (let i = 0; i < 60; i++) { L.growRival(S, 60); total += 1 - L.rivalMult(S); ticks++; }
      L.startTrip(S, { trip: 'sweep', risky: false, bias: 'balanced', contested: true }, 0, 0.9);
      L.collectTrip(S, 4 * HOUR);
    }
    expect(total / ticks).toBeLessThan(0.03);
  });

  it('heavy play (2 to 3 hours a day) with one contested trip a day sits near the 10% ceiling, which is the known limit of the tuning', () => {
    const avgLoss = (hoursPerDay) => {
      const S = rich(); let total = 0, ticks = 0;
      for (let day = 0; day < 14; day++) {
        for (let i = 0; i < hoursPerDay * 60; i++) { L.growRival(S, 60); total += 1 - L.rivalMult(S); ticks++; }
        L.startTrip(S, { trip: 'sweep', risky: false, bias: 'balanced', contested: true }, 0, 0.9);
        L.collectTrip(S, 4 * 3600 * 1000);
      }
      return total / ticks;
    };
    expect(avgLoss(2)).toBeGreaterThan(0.05);
    expect(avgLoss(2)).toBeLessThanOrEqual(0.1);
    expect(avgLoss(3)).toBeGreaterThan(0.08);
    expect(avgLoss(3)).toBeLessThanOrEqual(0.1); // never past the ceiling; more trips or hiring security bring it down
  });

  it('hiring security twice costs about 30 minutes of output and cuts 10 points', () => {
    const S = rich(); S.rival.share = 0.3; S.ore = 1e18;
    const o = L.ops(S) , c1 = L.hireSecurity(S).cost, c2 = L.hireSecurity(S).cost;
    expect(S.rival.share).toBeCloseTo(0.2, 10);
    expect((c1 + c2) / (L.ops(S) * 60 * 30)).toBeGreaterThan(0.9);
    expect((c1 + c2) / (L.ops(S) * 60 * 30)).toBeLessThan(1.1);
    expect(o).toBeGreaterThan(0);
  });
});

describe('SIPHON security pricing', () => {
  const unlocked = (share = 0) => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 40, laser: 30 }; S.ore = 1e15; S.rival.share = share; return S; };
  const minutes = (S) => L.securityCost(S) / (L.ops(S) * 60); // the price in minutes of output (output itself shrinks with SIPHON's share)

  it('costs 15 minutes of output when SIPHON holds 5 points or more', () => {
    expect(minutes(unlocked(0.05))).toBeCloseTo(15, 1);
    expect(minutes(unlocked(0.3))).toBeCloseTo(15, 1);
  });

  it('costs in proportion when SIPHON holds less than 5 points, so a small claim is cheap to remove', () => {
    expect(minutes(unlocked(0.02))).toBeCloseTo(15 * 0.4, 1);
    const S = unlocked(0.02), cost = L.securityCost(S), r = L.hireSecurity(S);
    expect(r).toMatchObject({ ok: true, cost });
    expect(r.cut).toBeCloseTo(0.02, 10);
    expect(S.ore).toBe(1e15 - cost);
    expect(S.rival.share).toBe(0);
  });

  it('never charges more than the full price, and a tiny claim costs a tiny amount', () => {
    const tiny = unlocked(0.00017);
    expect(minutes(tiny)).toBeLessThan(0.1);
    expect(L.securityCost(tiny)).toBeGreaterThanOrEqual(1);
  });

  it('still shows the full price when SIPHON holds nothing', () => {
    expect(minutes(unlocked(0))).toBeCloseTo(15, 1);
  });
});

describe('eventEffects', () => {
  const ev = (id) => L.EVENTS.find((e) => e.id === id);

  it('says what each event does as short chips', () => {
    expect(L.eventEffects(ev('meteor'))).toEqual([{ icon: 'comet', label: '×2 flyers' }]);
    expect(L.eventEffects(ev('rich'))).toEqual([{ icon: 'ore', label: '×2 comet ore' }]);
  });

  it('lists both effects when an event has both, and none when it changes nothing', () => {
    expect(L.eventEffects({ flyerRate: 3, cometMult: 2 })).toEqual([{ icon: 'comet', label: '×3 flyers' }, { icon: 'ore', label: '×2 comet ore' }]);
    expect(L.eventEffects({ flyerRate: 1, cometMult: 1 })).toEqual([]);
  });

  it('gives every event at least one effect', () => {
    for (const e of L.EVENTS) expect(L.eventEffects(e).length, e.id).toBeGreaterThan(0);
  });
});

describe('upEffect', () => {
  const eff = (id) => L.upEffect(UPS.find((u) => u.id === id));

  it('says what each upgrade does as a kind and a short label', () => {
    expect(eff('bits')).toEqual({ kind: 'tap', label: '×2' });
    expect(eff('hammer')).toEqual({ kind: 'tap', label: '×3' });
    expect(eff('pulse')).toEqual({ kind: 'tap', label: '×5' });
    expect(eff('singular')).toEqual({ kind: 'tap', label: '×10' });
    expect(eff('tune1')).toEqual({ kind: 'fleet', label: '×1.25' });
    expect(eff('tune2')).toEqual({ kind: 'fleet', label: '×1.5' });
    expect(eff('tune3')).toEqual({ kind: 'fleet', label: '×2' });
    expect(eff('tune5')).toEqual({ kind: 'fleet', label: '×2.5' });
    expect(eff('tune7')).toEqual({ kind: 'fleet', label: '×4' });
    expect(eff('uplink')).toEqual({ kind: 'link', label: '+5% of t/s' });
    expect(eff('uplink2')).toEqual({ kind: 'link', label: '+10% of t/s' });
    expect(eff('uplink3')).toEqual({ kind: 'link', label: '+25% of t/s' });
  });

  it('covers every upgrade with exactly one effect and a non-empty label', () => {
    for (const u of UPS) {
      const e = L.upEffect(u);
      expect(['tap', 'fleet', 'link'], u.id).toContain(e.kind);
      expect(e.label.length, u.id).toBeGreaterThan(1);
      expect(e.label, u.id).not.toContain('undefined');
      expect(e.label, u.id).not.toContain('NaN');
      expect([u.tap, u.prod, u.link].filter(Boolean), u.id).toHaveLength(1); // the helper's one-effect assumption holds for the data
    }
  });
});

describe('vesselRing', () => {
  const ring = (n) => { const S = L.fresh(0); if (n) S.owned = { drone: n }; return L.vesselRing(S, GENS[0]); };

  it('counts toward the first doubling from zero', () => {
    expect(ring(0)).toEqual({ n: 0, prev: 0, next: 10, progress: 0, maxed: false });
    expect(ring(5)).toEqual({ n: 5, prev: 0, next: 10, progress: 50, maxed: false });
    expect(ring(9)).toEqual({ n: 9, prev: 0, next: 10, progress: 90, maxed: false });
  });

  it('restarts at each milestone', () => {
    expect(ring(10)).toEqual({ n: 10, prev: 10, next: 25, progress: 0, maxed: false });
    expect(ring(24).progress).toBeCloseTo((14 / 15) * 100, 10);
    expect(ring(25)).toMatchObject({ prev: 25, next: 50, progress: 0 });
    expect(ring(199)).toMatchObject({ prev: 150, next: 200, maxed: false });
    expect(ring(199).progress).toBeCloseTo(98, 10);
  });

  it('is full and maxed from the last doubling on, however many you own', () => {
    expect(ring(200)).toEqual({ n: 200, prev: 200, next: null, progress: 100, maxed: true });
    expect(ring(1000)).toMatchObject({ n: 1000, next: null, progress: 100, maxed: true });
  });
});

describe('fmtShort', () => {
  it('writes a time as tight as a ring can hold', () => {
    expect(L.fmtShort(10740)).toBe('2h59m');
    expect(L.fmtShort(3600)).toBe('1h');
    expect(L.fmtShort(8 * 3600)).toBe('8h');
    expect(L.fmtShort(3601)).toBe('1h1m');
    expect(L.fmtShort(5400)).toBe('1h30m');
    expect(L.fmtShort(600)).toBe('10m');
    expect(L.fmtShort(61)).toBe('2m');
    expect(L.fmtShort(59)).toBe('59s');
    expect(L.fmtShort(1)).toBe('1s');
  });

  it('rolls a rounded-up minute into the hour and copes with nothing left', () => {
    expect(L.fmtShort(3 * 3600 - 10)).toBe('3h');
    expect(L.fmtShort(0)).toBe('0s');
    expect(L.fmtShort(-5)).toBe('0s');
  });
});

describe('expedition state', () => {
  it('fresh state has expedition null, data 0, trips 0, tripsLost 0', () => {
    const S = L.fresh(0);
    expect(S.expedition).toBeNull();
    expect(S.data).toBe(0);
    expect(S.stats.trips).toBe(0);
    expect(S.stats.tripsLost).toBe(0);
  });
});

describe('expeditions', () => {
  const HOUR = 3600 * 1000;
  const unlockedWithFleet = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 40, laser: 30 }; return S; };
  const pick = (over = {}) => ({ trip: 'sweep', risky: false, bias: 'balanced', ...over });

  it('are locked until the first relocation', () => {
    expect(L.expeditionsUnlocked(L.fresh(0))).toBe(false);
    expect(L.expeditionsUnlocked(unlockedWithFleet())).toBe(true);
  });

  it('pay the floors at no output, safe and balanced', () => {
    const S = unlockedWithFleet(); S.owned = {};
    expect(L.tripReward(S, L.tripById('survey'), false, 'balanced')).toEqual({ ore: 100, data: 1 });
    expect(L.tripReward(S, L.tripById('sweep'), false, 'balanced')).toEqual({ ore: 400, data: 5 });
    expect(L.tripReward(S, L.tripById('haul'), false, 'balanced')).toEqual({ ore: 900, data: 12 });
  });

  it('pay minutes of output when output is high, scaled by risk and bias', () => {
    const S = unlockedWithFleet(), o = L.ops(S);
    expect(L.tripReward(S, L.tripById('sweep'), false, 'balanced').ore).toBe(Math.round(o * 60 * 26));
    expect(L.tripReward(S, L.tripById('sweep'), true, 'balanced').ore).toBe(Math.round(o * 60 * 26 * 1.6));
    expect(L.tripReward(S, L.tripById('sweep'), false, 'ore').ore).toBe(Math.round(o * 60 * 26 * 1.25));
    expect(L.tripReward(S, L.tripById('sweep'), false, 'data').ore).toBe(Math.round(o * 60 * 26 * 0.5));
  });

  it('scale research data by risk and bias and never pay less than 1', () => {
    const S = unlockedWithFleet();
    expect(L.tripReward(S, L.tripById('haul'), true, 'balanced').data).toBe(19);
    expect(L.tripReward(S, L.tripById('survey'), false, 'ore').data).toBe(1);
    expect(L.tripReward(S, L.tripById('sweep'), false, 'data').data).toBe(8);
    for (const t of ['survey', 'sweep', 'haul']) for (const b of ['ore', 'balanced', 'data']) {
      expect(L.tripReward(S, L.tripById(t), false, b).data).toBeGreaterThanOrEqual(1);
    }
  });

  it('refuse to start when locked, when a trip is already out, or for an unknown trip or bias', () => {
    const locked = L.fresh(0);
    expect(L.startTrip(locked, pick(), 1000, 0.9)).toBe(false);
    expect(locked.expedition).toBeNull();
    const S = unlockedWithFleet();
    expect(L.startTrip(S, pick({ trip: 'warp' }), 1000, 0.9)).toBe(false);
    expect(L.startTrip(S, pick({ bias: 'x' }), 1000, 0.9)).toBe(false);
    expect(L.startTrip(S, pick(), 1000, 0.9)).toBe(true);
    const first = { ...S.expedition };
    expect(L.startTrip(S, pick({ trip: 'haul' }), 2000, 0.9)).toBe(false);
    expect(S.expedition).toEqual(first);
  });

  it('roll the risky outcome once at start and store it', () => {
    const lost = unlockedWithFleet(); L.startTrip(lost, pick({ risky: true }), 0, 0.29);
    expect(lost.expedition.lost).toBe(true);
    const kept = unlockedWithFleet(); L.startTrip(kept, pick({ risky: true }), 0, 0.3);
    expect(kept.expedition.lost).toBe(false);
    const safe = unlockedWithFleet(); L.startTrip(safe, pick({ risky: false }), 0, 0);
    expect(safe.expedition.lost).toBe(false);
    expect(safe.expedition.endsAt).toBe(4 * HOUR);
  });

  it('are away until the end time and back from then on', () => {
    const S = unlockedWithFleet(); L.startTrip(S, pick(), 0, 0.9);
    expect(L.tripState(L.fresh(0), 0).phase).toBe('idle');
    expect(L.tripState(S, 1000)).toMatchObject({ phase: 'away', msLeft: 4 * HOUR - 1000 });
    expect(L.tripState(S, 4 * HOUR - 1).phase).toBe('away');
    expect(L.tripState(S, 4 * HOUR).phase).toBe('back');
    expect(L.tripState(S, 99 * HOUR).phase).toBe('back');
  });

  it('never run longer than the trip when the clock moves backwards', () => {
    const S = unlockedWithFleet(); L.startTrip(S, pick(), 10 * HOUR, 0.9);
    const st = L.tripState(S, 9 * HOUR);
    expect(st.phase).toBe('away');
    expect(st.msLeft).toBeLessThanOrEqual(4 * HOUR);
  });

  it('collect nothing while away, pay once when back, and then go idle', () => {
    const S = unlockedWithFleet(); L.startTrip(S, pick(), 0, 0.9);
    expect(L.collectTrip(S, 1000)).toBeNull();
    const before = S.ore, r = L.collectTrip(S, 4 * HOUR);
    expect(r.lost).toBe(false);
    expect(S.ore).toBe(before + r.ore);
    expect(S.data).toBe(r.data);
    expect(S.stats.trips).toBe(1);
    expect(S.expedition).toBeNull();
    expect(L.collectTrip(S, 5 * HOUR)).toBeNull();
    expect(S.ore).toBe(before + r.ore);
  });

  it('pay nothing for a lost trip but free the slot and count it', () => {
    const S = unlockedWithFleet(); L.startTrip(S, pick({ risky: true }), 0, 0.1);
    const before = S.ore, r = L.collectTrip(S, 4 * HOUR);
    expect(r).toMatchObject({ ore: 0, data: 0, lost: true });
    expect(S.ore).toBe(before);
    expect(S.data).toBe(0);
    expect(S.stats.tripsLost).toBe(1);
    expect(S.stats.trips).toBe(1);
    expect(S.expedition).toBeNull();
  });

  it('survive a relocation and pay from the output at collect time', () => {
    const S = unlockedWithFleet(); L.startTrip(S, pick(), 0, 0.9);
    S.total = 5e6;
    expect(L.relocate(S)).toBeGreaterThan(0);
    expect(S.expedition).not.toBeNull();
    S.owned = { drone: 100 };
    const expected = L.tripReward(S, L.tripById('sweep'), false, 'balanced').ore;
    expect(L.collectTrip(S, 4 * HOUR).ore).toBe(expected);
  });
});

describe('first belt gate', () => {
  const rich = () => { const S = L.fresh(0); S.ore = 1e15; S.total = 1e15; return S; };
  const gen = (id) => GENS.find((g) => g.id === id);
  const up = (id) => UPS.find((u) => u.id === id);

  it('keeps the foundry and the collector out of reach before the first relocation', () => {
    for (const id of ['foundry', 'collector']) {
      const S = rich(), r = L.buyVessel(S, gen(id), 1);
      expect(r).toMatchObject({ ok: false, belt: true });
      expect(S.ore).toBe(1e15);
      expect(L.own(S, id)).toBe(0);
    }
  });

  it('keeps upgrades costing 600,000 or more out of reach, but not cheaper ones', () => {
    const S = rich();
    expect(L.buyUpgrade(S, up('tune2'))).toBe(false);
    expect(S.ups.tune2).toBeUndefined();
    expect(L.buyUpgrade(S, up('plasma'))).toBe(true);
    expect(L.upgradeNeedsBelt(S, up('tune2'))).toBe(true);
    expect(L.upgradeNeedsBelt(S, up('plasma'))).toBe(false);
  });

  it('lets everything be bought after the first relocation', () => {
    const S = rich(); S.runs = 1;
    expect(L.buyVessel(S, gen('foundry'), 1).ok).toBe(true);
    expect(L.buyVessel(S, gen('collector'), 1).ok).toBe(true);
    expect(L.buyUpgrade(S, up('tune2'))).toBe(true);
    expect(L.vesselNeedsBelt(S, gen('foundry'))).toBe(false);
  });

  it('lets a first-run player who already owns a gated vessel keep buying it', () => {
    const S = rich(); S.owned = { foundry: 2 };
    expect(L.vesselNeedsBelt(S, gen('foundry'))).toBe(false);
    expect(L.buyVessel(S, gen('foundry'), 1).ok).toBe(true);
    expect(L.own(S, 'foundry')).toBe(3);
    expect(L.vesselNeedsBelt(S, gen('collector'))).toBe(false); // owning one gated vessel opens the other
  });

  it('opens up for good once you relocate', () => {
    const S = L.fresh(0); S.ore = 1e15; S.total = 5e6;
    expect(L.relocate(S)).toBeGreaterThan(0);
    S.ore = 1e15;
    expect(L.buyVessel(S, gen('collector'), 1).ok).toBe(true);
  });
});

describe('first belt gate pacing', () => {
  it('does not delay the first relocation: 1,000,000 ore arrives as fast with the gate as without', () => {
    const open = simulate({ milestones: [1e6], tapsPerSec: 3, waitForBest: false });
    const gated = simulate({ milestones: [1e6], tapsPerSec: 3, waitForBest: false, firstRun: true });
    expect(gated[1e6]).toBeDefined();
    expect(gated[1e6]).toBeLessThanOrEqual(open[1e6] + 1);
  });

  it('does slow a first run that tries to go far without relocating', () => {
    const open = simulate({ milestones: [1e9], tapsPerSec: 3, waitForBest: false });
    const gated = simulate({ milestones: [1e9], tapsPerSec: 3, waitForBest: false, firstRun: true, maxMinutes: 400 });
    expect(gated[1e9] === undefined || gated[1e9] > open[1e9]).toBe(true);
  });
});

describe('expedition review fixes', () => {
  const HOUR = 3600 * 1000;
  const fleet = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 40, laser: 30 }; return S; };
  const pick = { trip: 'sweep', risky: false, bias: 'balanced' };

  it('settling a trip after the clock moved back shortens its end so it cannot stretch later', () => {
    const S = fleet(); L.startTrip(S, pick, 10 * HOUR, 0.9);
    L.settleTrip(S, 5 * HOUR);
    expect(S.expedition.endsAt).toBe(9 * HOUR);
    expect(L.tripState(S, 9 * HOUR).phase).toBe('back');
    expect(L.tripState(S, 8 * HOUR).phase).toBe('away');
  });

  it('settling leaves a trip alone when the clock has not moved back, and copes with no trip', () => {
    const S = fleet(); L.startTrip(S, pick, 0, 0.9);
    L.settleTrip(S, 1 * HOUR);
    expect(S.expedition.endsAt).toBe(4 * HOUR);
    expect(() => L.settleTrip(L.fresh(0), 5)).not.toThrow();
  });

  it('relocating with a returned trip banks the reward at the output you had, and pays it into the new run', () => {
    const S = fleet(); L.startTrip(S, pick, 0, 0.9);
    S.total = 5e6;
    const expected = L.tripReward(S, L.tripById('sweep'), false, 'balanced');
    const r = L.relocateNow(S, 4 * HOUR);
    expect(r.gain).toBeGreaterThan(0);
    expect(r.trip).toMatchObject({ ore: expected.ore, data: expected.data, lost: false });
    expect(S.ore).toBe(expected.ore);
    expect(S.data).toBe(expected.data);
    expect(S.owned).toEqual({});
    expect(S.expedition).toBeNull();
    expect(L.collectTrip(S, 5 * HOUR)).toBeNull();
  });

  it('relocating leaves a trip that is still out, and a refused relocation leaves everything', () => {
    const away = fleet(); L.startTrip(away, pick, 0, 0.9); away.total = 5e6;
    expect(L.relocateNow(away, 1 * HOUR).trip).toBeNull();
    expect(away.expedition).not.toBeNull();
    const refused = fleet(); L.startTrip(refused, pick, 0, 0.9); refused.total = 0;
    expect(L.relocateNow(refused, 4 * HOUR)).toMatchObject({ gain: 0, trip: null });
    expect(refused.expedition).not.toBeNull();
    expect(refused.owned).toEqual({ drone: 40, laser: 30 });
  });

  it('a lost returned trip banks nothing when you relocate', () => {
    const S = fleet(); L.startTrip(S, { ...pick, risky: true }, 0, 0.1); S.total = 5e6;
    const r = L.relocateNow(S, 4 * HOUR);
    expect(r.trip).toMatchObject({ ore: 0, data: 0, lost: true });
    expect(S.ore).toBe(0);
    expect(S.expedition).toBeNull();
  });

  it('owning one gated vessel opens the other, so the dearer one never outruns the cheaper', () => {
    const S = L.fresh(0); S.ore = 1e15; S.total = 1e15; S.owned = { collector: 1 };
    expect(L.vesselNeedsBelt(S, GENS.find((g) => g.id === 'foundry'))).toBe(false);
    expect(L.buyVessel(S, GENS.find((g) => g.id === 'foundry'), 1).ok).toBe(true);
  });
});

describe('expedition balance', () => {
  const rich = () => { const S = L.fresh(0); S.runs = 1; S.owned = { drone: 60, laser: 50, tug: 40, barge: 30, refinery: 20, foundry: 15, collector: 10 }; return S; };

  it('a never-idle slot earns about 10-12% of vessel output in ore, and at most 15% when ore-heavy', () => {
    const S = rich(), o = L.ops(S);
    for (const t of TRIPS) {
      const share = (bias) => L.tripReward(S, t, false, bias).ore / (o * 3600 * t.hours);
      expect(share('balanced')).toBeGreaterThan(0.09);
      expect(share('balanced')).toBeLessThan(0.12);
      expect(share('ore')).toBeLessThanOrEqual(0.15);
    }
  });

  it('a risky trip is worth about 12% more than a safe one on average in ore, and in data on the longer trips', () => {
    const S = rich(), keep = 1 - TRIP_RISKY.loseChance, ev = (r, s, k) => keep * r[k] / s[k];
    for (const t of TRIPS) {
      const safe = L.tripReward(S, t, false, 'balanced'), risky = L.tripReward(S, t, true, 'balanced');
      expect(ev(risky, safe, 'ore')).toBeGreaterThan(1.11);
      expect(ev(risky, safe, 'ore')).toBeLessThan(1.13);
      if (t.data >= 5) { expect(ev(risky, safe, 'data')).toBeGreaterThan(1.1); expect(ev(risky, safe, 'data')).toBeLessThan(1.13); }
    }
    // Data is a whole number, so a risky 1-data Survey run pays 2 (not 1.6): about 1.4x on average. Known and accepted
    // while data cannot be spent; this pin notices if the numbers change.
    const sv = TRIPS[0];
    expect(ev(L.tripReward(S, sv, true, 'balanced'), L.tripReward(S, sv, false, 'balanced'), 'data')).toBeCloseTo(1.4, 5);
  });

  it('over a day, vessels stay the main income however the slot is used', () => {
    const S = rich(), o = L.ops(S), day = 24 * 3600;
    let ore = 0;
    for (const t of TRIPS.slice(2)) ore += Math.floor(24 / t.hours) * L.tripReward(S, t, false, 'ore').ore; // best case: back-to-back long hauls, ore-heavy
    expect(ore / (o * day)).toBeLessThan(0.15);
  });
});

describe('cargo pod (rewarded ad)', () => {
  it('pays 13 minutes of output with a 300 t floor', () => {
    expect(L.podReward(state())).toBe(300);
    expect(L.podReward(state({ owned: { laser: 10 } }))).toBe(20 * 60 * 13);
    expect(L.podReward(state({ owned: { laser: 10 }, frenzyUntil: NOW + 1e6 }))).toBe(20 * 60 * 13);
  });

  it('pays once, then waits 10 minutes', () => {
    const S = state({ owned: { laser: 10 } });
    expect(L.claimPod(S, NOW)).toBe(15600);
    expect(S.ore).toBe(15600);
    expect(S.podReadyAt).toBe(NOW + 600000);
    expect(L.podWaitMs(S, NOW + 1000)).toBe(599000);
    expect(L.claimPod(S, NOW + 1000)).toBe(0);
    expect(S.ore).toBe(15600);
    expect(L.podWaitMs(S, NOW + 600000)).toBe(0);
    expect(L.claimPod(S, NOW + 600000)).toBe(15600);
  });

  it('counts as reward ore, not toward the mine mission', () => {
    const S = state();
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'mine', target: 1000, progress: 0, claimed: false },
      { type: 'tap', target: 5, progress: 0, claimed: false },
      { type: 'buy', target: 5, progress: 0, claimed: false }] };
    L.claimPod(S, NOW);
    expect(S.daily.missions[0].progress).toBe(0);
    expect(S.allTime).toBe(300);
  });
});

describe('shop', () => {
  it('has the six products with unique ids', () => {
    expect(PRODUCTS.map((p) => p.id)).toEqual(['remove_ads', 'starter_bundle', 'boost_25', 'ore_small', 'ore_medium', 'ore_large']);
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(6);
    for (const p of PRODUCTS) expect(p.id).toMatch(/^[a-z0-9_]+$/);
  });

  it('packs pay hours of current output with a floor', () => {
    const small = L.productById('ore_small'), large = L.productById('ore_large');
    expect(L.productOre(state(), small)).toBe(2000);
    const S = state({ owned: { laser: 10 } }); // 20 t/s
    expect(L.productOre(S, small)).toBe(20 * 3600);
    expect(L.productOre(S, large)).toBe(20 * 3600 * 24);
    expect(L.productOre(S, L.productById('remove_ads'))).toBe(0);
  });

  it('a pack is repeatable but never granted twice for the same order', () => {
    const S = state({ owned: { laser: 10 } });
    expect(L.applyPurchase(S, 'ore_small', 'order-1', NOW)).toMatchObject({ ok: true, ore: 72000, restored: false });
    expect(S.ore).toBe(72000);
    expect(L.applyPurchase(S, 'ore_small', 'order-1', NOW)).toMatchObject({ ok: true, ore: 0, restored: true });
    expect(S.ore).toBe(72000);
    expect(L.applyPurchase(S, 'ore_small', 'order-2', NOW).ore).toBe(72000);
    expect(S.ore).toBe(144000);
  });

  it('remembers only the latest 50 order ids', () => {
    const S = state();
    for (let i = 0; i < 60; i++) L.applyPurchase(S, 'ore_small', 'o' + i, NOW);
    expect(S.granted).toHaveLength(50);
    expect(S.granted[0]).toBe('o59');
  });

  it('purchased ore counts as reward ore (not the mine mission)', () => {
    const S = state();
    S.daily = { day: 'x', chest: false, missions: [
      { type: 'mine', target: 1000, progress: 0, claimed: false },
      { type: 'tap', target: 5, progress: 0, claimed: false },
      { type: 'buy', target: 5, progress: 0, claimed: false }] };
    L.applyPurchase(S, 'ore_small', 'x', NOW);
    expect(S.daily.missions[0].progress).toBe(0);
    expect(S.allTime).toBe(2000);
  });

  it('remove ads sets the flag once', () => {
    const S = state();
    expect(L.adsRemoved(S)).toBe(false);
    expect(L.applyPurchase(S, 'remove_ads', 'a', NOW)).toMatchObject({ ok: true, restored: false });
    expect(L.adsRemoved(S)).toBe(true);
    expect(L.applyPurchase(S, 'remove_ads', 'b', NOW).restored).toBe(true);
    expect(L.owns(S, 'remove_ads')).toBe(true);
  });

  it('the boost multiplies output and taps by 1.25 and survives relocate', () => {
    const S = state({ total: 4e6, owned: { laser: 10 }, ups: { bits: true } });
    const o = L.ops(S), t = L.tapValue(S, NOW, 0);
    L.applyPurchase(S, 'boost_25', 'b', NOW);
    expect(L.ops(S)).toBeCloseTo(o * 1.25, 9);
    expect(L.tapValue(S, NOW, 0)).toBeCloseTo(t * 1.25, 9);
    L.relocate(S);
    expect(S.iap.boost).toBe(true);
    expect(L.iapMult(S)).toBe(1.25);
  });

  it('starter bundle pays once: ore plus a 120 s frenzy', () => {
    const S = state({ owned: { laser: 10 } });
    const r = L.applyPurchase(S, 'starter_bundle', 's', NOW);
    expect(r).toMatchObject({ ok: true, ore: 20 * 3600 * 3, frenzy: 120, restored: false });
    expect(S.frenzyUntil).toBe(NOW + 120000);
    expect(L.applyPurchase(S, 'starter_bundle', 's2', NOW)).toMatchObject({ ore: 0, restored: true });
    expect(S.ore).toBe(20 * 3600 * 3);
  });

  it('restoreOwned sets flags without paying', () => {
    const S = state();
    L.restoreOwned(S, 'remove_ads'); L.restoreOwned(S, 'boost_25'); L.restoreOwned(S, 'starter_bundle'); L.restoreOwned(S, 'ore_small');
    expect(S.iap).toEqual({ removeAds: true, starter: true, boost: true });
    expect(S.ore).toBe(0);
  });

  it('unknown products are refused', () => {
    expect(L.applyPurchase(state(), 'gold_bars', 'x', NOW).ok).toBe(false);
  });
});

describe('save-shape defaults', () => {
  describe('easter eggs', () => {
    it('a rubber duck is rare: about 1 flyer in 33', () => {
      expect(L.DUCK_CHANCE).toBe(0.03);
      expect(L.isDuck(0)).toBe(true);
      expect(L.isDuck(0.0299)).toBe(true);
      expect(L.isDuck(0.03)).toBe(false);
      expect(L.isDuck(0.99)).toBe(false);
    });
    it('catching a duck pays 30 to 60 minutes of output, a short boost, and counts as a flyer', () => {
      const S = state({ owned: { laser: 10 } }); // 20 t/s = 1,200 t/min
      const lo = L.catchDuck(S, NOW, 0), hi = L.catchDuck(S, NOW, 1);
      expect(lo.gain).toBeCloseTo(30 * 1200, 6); expect(hi.gain).toBeCloseTo(60 * 1200, 6);
      expect(lo.sec).toBe(20);
      expect(S.stats.ducks).toBe(2); expect(S.stats.comets).toBe(2); expect(S.stats.ships).toBe(0);
      expect(S.frenzyUntil).toBeGreaterThan(NOW);
      expect(S.ore).toBeCloseTo(lo.gain + hi.gain, 6);
    });
    it('has a floor for a brand new player, and an event multiplier applies', () => {
      expect(L.catchDuck(state(), NOW, 0).gain).toBe(2000);
      expect(L.catchDuck(state(), NOW, 0, 2).gain).toBe(4000);
    });
    it('a duck counts toward the comet mission', () => {
      const S = state();
      S.daily = { day: 'x', chest: false, missions: [
        { type: 'comet', target: 3, progress: 0, claimed: false },
        { type: 'tap', target: 5, progress: 0, claimed: false },
        { type: 'buy', target: 5, progress: 0, claimed: false }] };
      L.catchDuck(S, NOW, 0.5);
      expect(S.daily.missions[0].progress).toBe(1);
    });
    const run = (inputs, t0 = 0, gap = 500) => {
      let st = { i: 0, at: 0 }, done = false;
      inputs.forEach((x, k) => { const r = L.feedSecretCode(st, x, t0 + k * gap); st = r.state; done = done || r.done; });
      return done;
    };
    it('the secret code is up up down down left right left right tap tap', () => {
      expect(L.SECRET_CODE).toEqual(['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't']);
      expect(run(['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'])).toBe(true);
    });
    it('a wrong step starts over, and a mistake that is the first step keeps one in hand', () => {
      expect(run(['u', 'u', 'd', 'l', 'r', 'l', 'r', 't', 't'])).toBe(false);
      expect(run(['u', 'u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'])).toBe(true); // an extra 'u' then the real code
      expect(run(['t', 't', 'u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'])).toBe(true); // ordinary taps before it do not matter
    });
    it('ordinary play never triggers it, and a pause of over 3 seconds starts over', () => {
      expect(run(Array(200).fill('t'))).toBe(false);
      expect(run(['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'], 0, 3500)).toBe(false);
      expect(run(['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'], 0, 2900)).toBe(true);
    });
    it('after it fires it is ready for the next time', () => {
      expect(run(['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't', 'u', 'u', 'd', 'd', 'l', 'r', 'l', 'r', 't', 't'])).toBe(true);
    });
  });

  describe('secret commendations are hidden', () => {
    it('Old School comes from switching on 8-bit mode', () => {
      const S = state();
      expect(L.checkAch(S).map((a) => a.id)).not.toContain('rt1');
      L.noteRetro(S);
      expect(S.stats.retro).toBe(1);
      expect(L.checkAch(S).map((a) => a.id)).toContain('rt1');
      expect(L.chainHidden(S, L.CHAINS.find((c) => c.id === 'retro'))).toBe(false);
    });
    it('the total number of commendations stays hidden until every secret one is earned', () => {
      const S = state();
      expect(L.secretsDone(S)).toBe(false);
      for (const a of ACHS.filter((x) => x.secret)) S.ach[a.id] = true;
      expect(L.secretsDone(S)).toBe(true);
      S.ach.rt1 = false;
      expect(L.secretsDone(S)).toBe(false);   // one missing is enough
    });
    it('a secret one stays out of sight until earned, but still counts once earned', () => {
      const S = state();
      const hidden = L.CHAINS.filter((c) => L.chainHidden(S, c));
      expect(hidden).toHaveLength(9);
      S.ach.n1 = true;
      expect(L.CHAINS.filter((c) => L.chainHidden(S, c))).toHaveLength(8);
      expect(L.achCount(S)).toBe(1);
    });
  });

  describe('cosmetic skins', () => {
    const rock = () => SKINS.find((k) => k.slot === 'rock' && k.cost === 2), pricey = () => SKINS.find((k) => k.cost >= 10);
    it('buying spends spare points, wears the skin, and cannot go below zero', () => {
      const S = state({ points: 3 });
      expect(L.spendablePoints(S)).toBe(3);
      expect(L.buySkin(S, rock().id)).toBe(true);
      expect(S.spent).toBe(2); expect(L.spendablePoints(S)).toBe(1);
      expect(L.wornSkin(S, 'rock').id).toBe(rock().id);
      expect(L.buySkin(S, rock().id)).toBe(false);   // already owned
      expect(L.buySkin(S, pricey().id)).toBe(false); // cannot afford it
      expect(S.spent).toBe(2);
      expect(L.buySkin(S, 'nope')).toBe(false);
    });
    it('is purely cosmetic: spending points never changes output or the survey bonus', () => {
      const S = state({ points: 12, power: 12, owned: { laser: 10 } });
      const before = { ops: L.ops(S), tap: L.tapValue(S, 0, L.ops(S)), mult: L.surveyMult(S), prev: L.relocatePreview(S).bonusBefore };
      L.buySkin(S, rock().id); L.buySkin(S, pricey().id);
      expect(S.spent).toBeGreaterThan(0);
      expect(L.ops(S)).toBe(before.ops);
      expect(L.tapValue(S, 0, L.ops(S))).toBe(before.tap);
      expect(L.surveyMult(S)).toBe(before.mult);
      expect(L.relocatePreview(S).bonusBefore).toBe(before.prev);
    });
    it('wearing needs an owned skin of the right slot, and an empty id restores the default', () => {
      const S = state({ points: 5 }), r = rock(), f = SKINS.find((k) => k.slot === 'fleet');
      expect(L.wearSkin(S, 'rock', r.id)).toBe(false); // not owned yet
      L.buySkin(S, r.id);
      expect(L.wearSkin(S, 'fleet', r.id)).toBe(false); // wrong slot
      expect(L.wearSkin(S, 'rock', '')).toBe(true);
      expect(L.wornSkin(S, 'rock')).toBe(null);
      expect(L.wearSkin(S, 'rock', r.id)).toBe(true);
      expect(f).toBeTruthy();
    });
    it('survives relocating, and new points can be spent', () => {
      const S = state({ points: 2, power: 2, total: 5e6 });
      L.buySkin(S, rock().id);
      expect(L.relocate(S)).toBeGreaterThan(0);
      expect(S.skins[rock().id]).toBe(true); expect(S.spent).toBe(2);
      expect(L.spendablePoints(S)).toBe(1); // 3 points earned, 2 spent
    });
  });

  it('fresh state has the documented fields', () => {
    const S = L.fresh(42);
    expect(Object.keys(S).sort()).toEqual(['ach', 'allTime', 'data', 'expedition', 'rival', 'daily', 'frenzyUntil', 'gifts', 'haptics', 'last', 'lastSupply', 'owned',
      'granted', 'iap', 'journalSeen', 'music', 'notify', 'podReadyAt', 'points', 'power', 'ore', 'runs', 'skins', 'look', 'spent', 'tutorial', 'sound', 'stats', 'streak', 'taps', 'total', 'ups', 'weekly'].sort());
    expect(S.last).toBe(42);
    expect(S.sound).toBe(true);
  });
});

describe('pacing (README 3.12)', () => {
  // Simulated player: taps 5 times a second and, every second, buys the affordable item with the best payback.
  it('reaches the target totals within 15%', () => {
    const targets = { 1e4: 8, 1e5: 19, 1e6: 36, 1e7: 66, 1e9: 200 };
    const hit = simulate({ milestones: Object.keys(targets).map(Number), tapsPerSec: 5, waitForBest: false });
    for (const [ore, minutes] of Object.entries(targets)) {
      const got = hit[ore];
      expect(got, `ore ${ore}`).toBeDefined();
      expect(Math.abs(got / minutes - 1), `${ore} t at ${got.toFixed(1)} min vs ${minutes}`).toBeLessThanOrEqual(0.15);
    }
  });
});
