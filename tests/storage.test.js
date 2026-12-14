import { describe, it, expect } from 'vitest';
import { parseSave, serializeState } from '../src/storage.js';
import { fresh } from '../src/logic.js';
import { SKINS } from '../src/data.js';

const NOW = 2_000_000_000_000;
const goodSave = () => ({
  ore: 12.5, total: 500, allTime: 9000, taps: 40, points: 2, runs: 1,
  owned: { drone: 5, laser: 2 }, ups: { bits: true }, last: NOW - 60_000, sound: false, notify: true,
  ach: { t1: true }, gifts: { t1: 250 }, stats: { comets: 3, missions: 4, best: 5, ships: 2, drops: 6, chests: 1, capped: 1 }, streak: 3, lastSupply: '2026-03-10',
  daily: { day: '2026-03-10', chest: true, missions: [
    { type: 'tap', target: 150, progress: 20, claimed: false },
    { type: 'buy', target: 10, progress: 10, claimed: true },
    { type: 'comet', target: 3, progress: 1, claimed: false }] },
  frenzyUntil: NOW + 5000, podReadyAt: NOW + 1000,
  iap: { removeAds: true, boost: true }, granted: ['GPA.1', 'GPA.2'],
});
const parse = (o) => parseSave(typeof o === 'string' ? o : JSON.stringify(o), NOW);

describe('parseSave', () => {
  it('round-trips a good save', () => {
    const S = parse(goodSave());
    expect(S).toMatchObject({ ore: 12.5, total: 500, allTime: 9000, taps: 40, points: 2, runs: 1, sound: false, notify: true, streak: 3, lastSupply: '2026-03-10', frenzyUntil: NOW + 5000, podReadyAt: NOW + 1000 });
    expect(S.owned).toEqual({ drone: 5, laser: 2 });
    expect(S.ups).toEqual({ bits: true });
    expect(S.ach).toEqual({ t1: true });
    expect(S.gifts).toEqual({ t1: 250 });
    expect(S.stats).toEqual({ comets: 3, missions: 4, best: 5, ships: 2, drops: 6, chests: 1, capped: 1, night: 0, bare: 0, bestRun: 0, overdrive: 0, played: 0, peak: 0, ducks: 0, retro: 0, trips: 0, tripsLost: 0, siphonCuts: 0 });
    expect(S.daily.missions).toHaveLength(3);
    expect(S.daily.chest).toBe(true);
    expect(parse(serializeState(S, NOW))).toEqual({ ...S, last: NOW });
  });

  it('returns null for text that is not a JSON object', () => {
    for (const raw of ['', 'not json', '{', 'null', '5', '"x"', '[]', '[1,2]', 'true']) expect(parseSave(raw, NOW)).toBeNull();
  });

  it('an empty object gives defaults', () => {
    const S = parse({});
    expect(S).toEqual({ ...fresh(NOW), last: NOW });
  });

  it('bad numbers fall back to defaults', () => {
    const S = parse({ ...goodSave(), ore: -5, total: 'lots', taps: NaN, points: Infinity, runs: null, allTime: -1, streak: -2, frenzyUntil: 'x', podReadyAt: -1 });
    expect(S).toMatchObject({ podReadyAt: 0, ore: 0, total: 0, taps: 0, points: 0, runs: 0, allTime: 0, streak: 0, frenzyUntil: 0 });
  });

  it('JSON cannot carry NaN or Infinity, but null and strings are rejected too', () => {
    const S = parse('{"ore": null, "total": "5", "points": 1e999}');
    expect(S.ore).toBe(0);
    expect(S.total).toBe(0);
    expect(S.points).toBe(0); // 1e999 parses to Infinity
  });

  it('fractional counts are floored', () => {
    const S = parse({ ...goodSave(), taps: 12.9, points: 1.5, owned: { drone: 3.7 } });
    expect(S.taps).toBe(12);
    expect(S.points).toBe(1);
    expect(S.owned.drone).toBe(3);
  });

  it('drops unknown ids and non-true flags', () => {
    const S = parse({ ...goodSave(), owned: { drone: 1, ghost: 99, laser: -3, tug: 'x' }, ups: { bits: true, nope: true, tune1: 1 }, ach: { t1: true, zz: true, t2: 'yes' } });
    expect(S.owned).toEqual({ drone: 1 });
    expect(S.ups).toEqual({ bits: true });
    expect(S.ach).toEqual({ t1: true });
  });

  it('keeps waiting gifts only for earned commendations, and an older save has none', () => {
    const S = parse({ ...goodSave(), gifts: { t1: 300, t2: 500, zz: 9, h1: 'x' } });
    expect(S.gifts).toEqual({ t1: 300 });
    const { gifts, ...old } = goodSave();
    expect(parse(old).gifts).toEqual({});
  });

  it('reads play time and peak output, and an older save has zeros', () => {
    const S = parse({ ...goodSave(), stats: { comets: 1, played: 3600.5, peak: 42.5 } });
    expect(S.stats).toMatchObject({ played: 3600.5, peak: 42.5 });
    expect(parse({ ...goodSave(), stats: { played: -5, peak: 'x' } }).stats).toMatchObject({ played: 0, peak: 0 });
  });
  it('vibration defaults on and only an explicit false turns it off', () => {
    expect(parse({}).haptics).toBe(true);
    expect(parse({ haptics: false }).haptics).toBe(false);
    expect(parse({ haptics: 'no' }).haptics).toBe(true);
  });

  it('keeps the number of mission swaps used today, and an older save has none', () => {
    const g = goodSave();
    expect(parse({ ...g, daily: { ...g.daily, swaps: 2 } }).daily.swaps).toBe(2);
    expect(parse(g).daily.swaps).toBe(0);
    expect(parse({ ...g, daily: { ...g.daily, swaps: -3 } }).daily.swaps).toBe(0);
  });

  it('keeps valid weekly missions and drops broken ones', () => {
    const wk = { week: '2026-11-02', missions: [
      { type: 'tap', target: 2800, progress: 50, claimed: false },
      { type: 'daily', target: 12, progress: 99, claimed: true },
      { type: 'comet', target: 15, progress: 3, claimed: 'yes' }] };
    const S = parse({ ...goodSave(), weekly: wk });
    expect(S.weekly.week).toBe('2026-11-02');
    expect(S.weekly.missions[1]).toEqual({ type: 'daily', target: 12, progress: 12, claimed: true });   // progress clamped
    expect(S.weekly.missions[2].claimed).toBe(false);
    expect(parse(serializeState(S, NOW)).weekly).toEqual(S.weekly);
    expect(parse({ ...goodSave(), weekly: { ...wk, swaps: 2 } }).weekly.swaps).toBe(2);
    expect(parse({ ...goodSave(), weekly: wk }).weekly.swaps).toBe(0);                                   // an older weekly set has none used
    expect(parse(goodSave()).weekly).toBeNull();                                                          // an older save has none
    expect(parse({ ...goodSave(), weekly: { ...wk, missions: wk.missions.slice(0, 2) } }).weekly).toBeNull();
    expect(parse({ ...goodSave(), weekly: { ...wk, missions: [wk.missions[0], wk.missions[1], { type: 'warp', target: 5 }] } }).weekly).toBeNull();
    expect(parse({ ...goodSave(), weekly: { ...wk, week: 'monday' } }).weekly).toBeNull();
    expect(parse({ ...goodSave(), weekly: 'x' }).weekly).toBeNull();
  });

  it('skins: spent is capped at points earned, and only owned skins of the right slot can be worn', () => {
    const rockId = SKINS.find((k) => k.slot === 'rock').id, fleetId = SKINS.find((k) => k.slot === 'fleet').id;
    const S = parse({ ...goodSave(), points: 3, spent: 99, skins: { [rockId]: true, ghost: true }, look: { rock: rockId, fleet: fleetId, sky: 'ghost' } });
    expect(S.spent).toBe(3);
    expect(S.skins).toEqual({ [rockId]: true });
    expect(S.look).toEqual({ rock: rockId, fleet: '', sky: '' }); // fleet skin is not owned, sky is unknown
    const old = parse(goodSave());
    expect(old.spent).toBe(0); expect(old.skins).toEqual({}); expect(old.look).toEqual({ rock: '', fleet: '', sky: '' });
    expect(parse(serializeState(S, NOW))).toEqual({ ...S, last: NOW });
  });

  it('tutorial: new saves show it once; a save with any progress counts as seen', () => {
    expect(parse({}).tutorial).toBe(false);
    expect(parse({ tutorial: true }).tutorial).toBe(true);
    expect(parse({ taps: 3 }).tutorial).toBe(true);
    expect(parse({ allTime: 500 }).tutorial).toBe(true);
    expect(fresh(NOW).tutorial).toBe(false);
  });

  it('a streak skin can be worn from a save only if the best streak has earned it', () => {
    const base = { ...goodSave(), stats: { best: 6 }, look: { rock: '', fleet: '', sky: 'sky_ember' } };
    expect(parse(base).look.sky).toBe('');                                          // best streak 6 < 7: not earned
    expect(parse({ ...base, stats: { best: 7 } }).look.sky).toBe('sky_ember');       // earned, so it stays worn
  });

  it('8-bit mode count is read, and an older save has none', () => {
    expect(parse({ ...goodSave(), stats: { retro: 3 } }).stats.retro).toBe(3);
    expect(parse({ ...goodSave(), stats: { retro: -2 } }).stats.retro).toBe(0);
    expect(parse(goodSave()).stats.retro).toBe(0);
  });

  it('ducks caught is read, and an older save has none', () => {
    expect(parse({ ...goodSave(), stats: { comets: 9, ducks: 4 } }).stats.ducks).toBe(4);
    expect(parse({ ...goodSave(), stats: { ducks: -3 } }).stats.ducks).toBe(0);
    expect(parse(goodSave()).stats.ducks).toBe(0);
  });

  it('survey bonus (power): an old save keeps its bonus, a new one reads its own, junk becomes 0', () => {
    expect(parse({ ...goodSave(), points: 7 }).power).toBe(7);                 // saved before the split: every point was a bonus step
    expect(parse({ ...goodSave(), points: 7, power: 40 })).toMatchObject({ points: 7, power: 40 });
    expect(parse({ ...goodSave(), points: 7, power: 'lots' }).power).toBe(0);
    expect(parse({ ...goodSave(), points: 7, power: -4 }).power).toBe(0);
    expect(parse(serializeState(parse({ ...goodSave(), points: 3, power: 12 }), NOW)).power).toBe(12);
  });

  it('wrong container types are ignored, not fatal', () => {
    const S = parse({ ...goodSave(), owned: [1, 2], ups: 'x', ach: 5, stats: null, daily: 'x' });
    expect(S.owned).toEqual({});
    expect(S.ups).toEqual({});
    expect(S.ach).toEqual({});
    expect(S.stats).toEqual({ comets: 0, missions: 0, best: 0, ships: 0, drops: 0, chests: 0, capped: 0, night: 0, bare: 0, bestRun: 0, overdrive: 0, played: 0, peak: 0, ducks: 0, retro: 0, trips: 0, tripsLost: 0, siphonCuts: 0 });
    expect(S.daily).toBeNull();
  });

  it('lastSupply must look like YYYY-MM-DD', () => {
    for (const bad of ['', 'yesterday', '2026-3-1', '20260310', 5, null]) expect(parse({ ...goodSave(), lastSupply: bad }).lastSupply).toBe('');
    expect(parse({ ...goodSave(), lastSupply: '2026-03-10' }).lastSupply).toBe('2026-03-10');
  });

  it('daily needs exactly 3 valid missions', () => {
    const g = goodSave();
    const m = g.daily.missions;
    expect(parse({ ...g, daily: { ...g.daily, missions: m.slice(0, 2) } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, missions: [...m, m[0]] } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, missions: [m[0], m[1], { type: 'warp', target: 5 }] } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, missions: [m[0], m[1], { type: 'tap', target: 0 }] } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, missions: [m[0], m[1], null] } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, day: 'today' } }).daily).toBeNull();
    expect(parse({ ...g, daily: { ...g.daily, missions: 'x' } }).daily).toBeNull();
  });

  it('clamps mission progress to target and defaults claimed', () => {
    const g = goodSave();
    g.daily.missions[0] = { type: 'tap', target: 150, progress: 99999, claimed: 'yes' };
    const S = parse(g);
    expect(S.daily.missions[0]).toEqual({ type: 'tap', target: 150, progress: 150, claimed: false });
  });

  it('reads purchases and ignores junk', () => {
    const S = parse(goodSave());
    expect(S.iap).toEqual({ removeAds: true, starter: false, boost: true });
    expect(S.granted).toEqual(['GPA.1', 'GPA.2']);
    const T = parse({ ...goodSave(), iap: { removeAds: 'yes', boost: 1, starter: true, gold: true }, granted: ['ok', 5, '', null, 'x'.repeat(300)] });
    expect(T.iap).toEqual({ removeAds: false, starter: true, boost: false });
    expect(T.granted).toEqual(['ok']);
    expect(parse({ ...goodSave(), iap: 'x', granted: 'y' })).toMatchObject({ iap: { removeAds: false, starter: false, boost: false }, granted: [] });
  });

  it('an older save without the newer stats gets zeros, and ships never exceed flyers caught', () => {
    const old = parse({ ...goodSave(), stats: { comets: 7, missions: 2, best: 3 } });
    expect(old.stats).toEqual({ comets: 7, missions: 2, best: 3, ships: 0, drops: 0, chests: 0, capped: 0, night: 0, bare: 0, bestRun: 0, overdrive: 0, played: 0, peak: 0, ducks: 0, retro: 0, trips: 0, tripsLost: 0, siphonCuts: 0 });
    expect(parse({ ...goodSave(), stats: { comets: 3, ships: 50 } }).stats.ships).toBe(3);
    expect(parse({ ...goodSave(), stats: { comets: 3, ships: -4, drops: 'x', chests: NaN } }).stats).toMatchObject({ ships: 0, drops: 0, chests: 0 });
  });

  it('reads the journal progress and the newer secret counters', () => {
    const S = parse({ ...goodSave(), journalSeen: 4, stats: { comets: 5, night: 12, bare: 2, bestRun: 6, overdrive: 1 } });
    expect(S.journalSeen).toBe(4);
    expect(S.stats).toMatchObject({ night: 12, bare: 2, bestRun: 6, overdrive: 1 });
    expect(parse({ ...goodSave(), journalSeen: 999 }).journalSeen).toBe(10); // never more than there are chapters
    expect(parse({ ...goodSave(), journalSeen: -3 }).journalSeen).toBe(0);
    expect(parse({ ...goodSave(), journalSeen: 'x' }).journalSeen).toBe(0);
    expect(parse(goodSave()).journalSeen).toBe(0); // older saves have none
  });

  it('a save from the future cannot create negative time away', () => {
    expect(parse({ ...goodSave(), last: NOW + 1e9 }).last).toBe(NOW);
    expect(parse({ ...goodSave(), last: 'x' }).last).toBe(NOW);
  });

  it('lifetime ore is never below this run total', () => {
    expect(parse({ ...goodSave(), total: 5000, allTime: 10 }).allTime).toBe(5000);
  });

  it('sound defaults on and notify defaults off', () => {
    const S = parse({});
    expect(S.music).toBe(true);
    expect(parse({ music: false }).music).toBe(false);
    expect(parse({ music: 0 }).music).toBe(true);
    expect(S.sound).toBe(true);
    expect(S.notify).toBe(false);
    expect(parse({ sound: 0 }).sound).toBe(true);
    expect(parse({ sound: false }).sound).toBe(false);
  });

  it('partial data keeps what is valid', () => {
    const S = parse({ ore: 77, owned: { drone: 4 }, daily: { day: 'broken' } });
    expect(S.ore).toBe(77);
    expect(S.owned).toEqual({ drone: 4 });
    expect(S.daily).toBeNull();
  });
});

describe('expedition save fields', () => {
  const trip = { trip: 'sweep', risky: true, bias: 'ore', startedAt: NOW - 1000, endsAt: NOW + 3_600_000, lost: true, contested: false };

  it('a save with no expedition fields loads idle with 0 data', () => {
    const S = parse(goodSave());
    expect(S.expedition).toBeNull();
    expect(S.data).toBe(0);
    expect(S.stats.trips).toBe(0);
    expect(S.stats.tripsLost).toBe(0);
  });

  it('an expedition survives a save round trip, including the stored lost outcome', () => {
    const S = fresh(NOW);
    S.expedition = { ...trip }; S.data = 14; S.stats.trips = 3; S.stats.tripsLost = 1;
    const back = parse(serializeState(S, NOW));
    expect(back.expedition).toEqual(trip);
    expect(back.data).toBe(14);
    expect(back.stats.trips).toBe(3);
    expect(back.stats.tripsLost).toBe(1);
  });

  it('a corrupt expedition loads as idle', () => {
    const bad = [
      { ...trip, trip: 'warp' }, { ...trip, endsAt: NaN }, { ...trip, endsAt: 'soon' },
      { ...trip, startedAt: null }, { ...trip, bias: 'x' }, 5, 'trip', [], null,
    ];
    for (const e of bad) expect(parse({ ...goodSave(), expedition: e }).expedition).toBeNull();
  });

  it('an end time further away than the trip is long is clamped to its length', () => {
    const S = parse({ ...goodSave(), expedition: { ...trip, trip: 'survey', endsAt: NOW + 99 * 3_600_000 } });
    expect(S.expedition.endsAt).toBe(NOW + 3_600_000);
  });

  it('negative or fractional data is cleaned to a non-negative integer', () => {
    expect(parse({ ...goodSave(), data: -5 }).data).toBe(0);
    expect(parse({ ...goodSave(), data: 7.9 }).data).toBe(7);
    expect(parse({ ...goodSave(), data: 'x' }).data).toBe(0);
  });
});

describe('SIPHON save fields', () => {
  it('an old save loads with rival share 0', () => {
    expect(parse(goodSave()).rival).toEqual({ share: 0 });
  });

  it('rival share is clamped to 0..0.30 and bad values become 0', () => {
    const share = (v) => parse({ ...goodSave(), rival: { share: v } }).rival.share;
    expect(share(0.14)).toBe(0.14);
    expect(share(-1)).toBe(0);
    expect(share(0.9)).toBe(0.3);
    for (const bad of [NaN, 'x', null, undefined, {}]) expect(share(bad)).toBe(0);
    expect(parse({ ...goodSave(), rival: 5 }).rival).toEqual({ share: 0 });
    expect(parse({ ...goodSave(), rival: null }).rival).toEqual({ share: 0 });
  });

  it('the rival share survives a round trip', () => {
    const S = fresh(NOW); S.rival.share = 0.21; S.stats.siphonCuts = 4;
    const back = parse(serializeState(S, NOW));
    expect(back.rival.share).toBeCloseTo(0.21, 10);
    expect(back.stats.siphonCuts).toBe(4);
  });

  it('an expedition keeps its contested flag, and a missing flag means false', () => {
    const base = { trip: 'sweep', risky: false, bias: 'balanced', startedAt: NOW - 1000, endsAt: NOW + 3_600_000, lost: false };
    expect(parse({ ...goodSave(), expedition: { ...base, contested: true } }).expedition.contested).toBe(true);
    expect(parse({ ...goodSave(), expedition: base }).expedition.contested).toBe(false);
    expect(parse({ ...goodSave(), expedition: { ...base, contested: 'yes' } }).expedition.contested).toBe(false);
  });
});
