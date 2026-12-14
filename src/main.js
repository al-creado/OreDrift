import '@fontsource/big-shoulders-display/700';
import '@fontsource/big-shoulders-display/800';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './style.css';

import { FRENZY_MULT, SURVEY_BONUS } from './data.js';
import * as L from './logic.js';
import { createScene } from './scene.js';
import { createUI } from './ui.js';
import { sounds, setSoundEnabled, setRetro } from './audio.js';
import { startMusic, stopMusic } from './music.js';
import { beltFor } from './belts.js';
import { loadState, saveState } from './storage.js';
import * as native from './native.js';
import * as ads from './ads.js';
import * as store from './store.js';

/* Hosted privacy policy (GitHub Pages, from docs/). The Settings link only shows when this is non-empty. */
const PRIVACY_URL = 'https://al-creado.github.io/OreDrift/';
const SAVE_EVERY_MS = 5000;
/*
 * The Shop tab and Google Play Billing. Switched off until the app can sell for real (production access granted, in-app
 * products active in Play Console; see store/listing.md). Set to true then. Until Play has the products the items read
 * "Unavailable". The dev-only ?mockstore flag turns the store on for a desktop try-out.
 */
const SHOP_ENABLED = false;
const shopOn = () => SHOP_ENABLED || store.isMock();

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

let S = L.fresh(Date.now());
let lastT = Date.now();
let paused = false;
let ui, scene;
let catchRun = 0;        // comets and supply ships caught in a row, without letting one pass
let knownChapters = -1;  // journal chapters seen unlocked so far (-1 until the first check, so launch stays quiet)

const save = () => saveState(S, Date.now());

/* ---------- earning ---------- */
const WELCOME_MIN_SEC = 120; // shorter absences get a toast, not the welcome-back card
function offline(sec) {
  const r = L.applyOffline(S, sec);
  if (!r) return;
  if (sec >= WELCOME_MIN_SEC) ui.showWelcome({ sec, gain: r.gain, capped: r.capped });
  else ui.toast('Away ' + L.fmtDur(sec) + '. Your fleet mined +' + L.fmt(r.gain) + ' t at half rate' + (r.capped ? ' (capped at 8 h).' : '.'), 9000);
  offerDouble(r.gain);
}

/* Rewarded bonuses. With ads removed they are simply free; otherwise the player opts in to watch an ad. */
const rewardsOpen = () => L.adsRemoved(S) || ads.adsAvailable();
const getReward = () => (L.adsRemoved(S) ? Promise.resolve('rewarded') : ads.showRewarded());

/* Optional bonus: pays the offline earnings a second time. Nothing happens unless the player taps the button. */
let pendingDouble = 0; // offline earnings seen before ads finished starting
function offerDouble(amount) {
  if (!rewardsOpen()) { pendingDouble = amount; return; }
  pendingDouble = 0;
  const free = L.adsRemoved(S), label = (free ? 'Claim +' : 'Watch ad +') + L.fmt(amount);
  const go = async () => {
    ui.hideOffer(); ui.setWelcomeOffer(null);
    const res = await getReward();
    if (res === 'rewarded') {
      L.gain(S, amount);
      ui.welcomeDoubled(amount * 2);
      ui.toast('Bonus! +' + L.fmt(amount) + ' t.', 3500);
      sounds.claim();
      refresh(); save();
    } else if (res === 'closed') {
      ui.toast('The ad was closed before it finished, so no bonus.', 3500);
      offerDouble(amount);
    } else {
      ui.toast('No ad available right now. Try again in a moment.', 3500);
      offerDouble(amount);
    }
  };
  if (!ui.setWelcomeOffer(label, go)) ui.showOffer('Double your offline earnings?', label, go); // inside the welcome card when it is open
}

function tick(now) {
  const dt = (now - lastT) / 1000;
  lastT = now;
  if (dt <= 0) return;
  if (dt > 60) offline(dt); else { L.gain(S, L.ops(S, now) * dt); L.trackPlay(S, dt); L.growRival(S, dt); } // SIPHON only grows while you play, never while you are away
}

/* ---------- housekeeping: new day, new commendations ---------- */
function housekeeping(now) {
  const had = !!S.daily, hadWeekly = !!S.weekly;
  if (L.ensureDaily(S, new Date(now)) && had) ui.toast('New daily missions are ready.');
  if (L.ensureWeekly(S, new Date(now)) && hadWeekly) ui.toast('New weekly missions are ready.');
  const earned = L.checkAch(S);
  if (earned.length) announceAch(earned);
  // A new chapter of the Captain's journal may have unlocked.
  const chapters = L.journalUnlocked(S);
  S.journalSeen = Math.min(S.journalSeen, chapters.length); // chapters now open in order; never count one that is locked as seen
  if (knownChapters >= 0 && chapters.length > knownChapters) {
    const fresh = chapters.slice(knownChapters);
    ui.toast(fresh.length === 1 ? 'New journal entry: ' + fresh[0].title + '. Read it in the Captain\'s log.' : fresh.length + ' new journal entries. Read them in the Captain\'s log.', 4500);
  }
  knownChapters = chapters.length;
}

const pctText = (x) => L.fmtPct(x);

/**
 * Announces new commendations in the commendation banner (not the regular toast) and sets their ore gifts aside
 * for the player to claim on the Goals tab. One or a few unlock as separate banners in turn; many at once
 * (e.g. right after an update) become a single summary.
 */
function announceAch(list) {
  const gifts = list.map((a) => L.queueAchGift(S, a));
  ui.markNew(list.map((a) => a.id));
  if (list.length <= 3) {
    list.forEach((a, i) => ui.achPop({
      kicker: 'Commendation earned', chain: a.chain, name: a.name, tier: a.tier, sub: a.desc,
      reward: '+' + pctText(L.achBonus(a)) + ' output and taps · ' + L.fmt(gifts[i]) + ' t to claim on Goals',
    }));
  } else {
    const bonus = list.reduce((t, a) => t + L.achBonus(a), 0), ore = gifts.reduce((t, g) => t + g, 0);
    ui.achPop({
      kicker: 'Commendations earned', many: true, tier: Math.max(...list.map((a) => a.tier)),
      name: list.length + ' new', sub: list.slice(0, 3).map((a) => a.name).join(', ') + ' and ' + (list.length - 3) + ' more',
      reward: '+' + pctText(bonus) + ' output and taps · ' + L.fmt(ore) + ' t to claim on Goals',
    });
  }
  sounds.achievement();
  save();
}

/** Claims the waiting commendation gifts: one chain's, or all of them when chainId is null. */
function onClaimAch(chainId) {
  const g = L.claimAchGifts(S, chainId);
  if (!g) return;
  ui.toast('Commendation reward claimed. +' + L.fmt(g) + ' t.');
  sounds.claim();
  refresh(); save();
}

function refresh() {
  const now = Date.now();
  if (retroUntil && now >= retroUntil) endRetro();
  housekeeping(now);
  L.settleTrip(S, now); // a clock moved backwards cannot stretch a trip
  setSoundEnabled(S.sound);
  native.setHapticsEnabled(S.haptics);
  ui.update(now, new Date(now));
}

/* ---------- actions ---------- */
function doTap(x, y) {
  const v = L.tap(S, Date.now());
  scene.spawnTap(x, y, v);
  sounds.tap(); native.impact(false);
}

/** Catches whatever is passing: a supply ship (temporary boost) or a comet (a random amount of ore). */
function catchComet() {
  const now = Date.now();
  const kind = scene.catchComet(now);
  if (!kind) return;
  if (kind === 'ship') {
    const r = L.catchSupplyShip(S, now);
    ui.toast('Supply ship! Output ×' + FRENZY_MULT + ' for ' + r.sec + ' s.', 3500);
  } else if (kind === 'duck') {
    const r = L.catchDuck(S, now, Math.random(), L.cometMult(new Date(now)));
    ui.toast('A rubber duck! +' + L.fmt(r.gain) + ' t and output ×' + FRENZY_MULT + ' for ' + r.sec + ' s. Quack!', 4500);
  } else {
    const mult = L.cometMult(new Date(now)), r = L.catchComet(S, Math.random(), mult);
    ui.toast('Comet! +' + L.fmt(r.gain) + ' t of ore' + (mult > 1 ? ' (×' + mult + ' event)' : '') + '.', 3500);
  }
  catchRun++;
  L.noteCatchRun(S, catchRun);
  if (kind === 'duck') sounds.duckCaught(); else sounds.comet();
  native.impact(true);
  refresh();
}

function onBuy(g, mode) {
  const r = L.buyVessel(S, g, mode);
  if (!r.ok) return;
  for (const k of r.milestones) ui.toast(g.name + ' output doubled at ' + k + ' owned.');
  sounds.buy();
  refresh(); save();
}

function onBuyUp(u) {
  if (!L.buyUpgrade(S, u)) return;
  ui.toast('Installed ' + u.name + '.');
  sounds.install();
  refresh(); save();
}

function onRelocate() {
  const { gain: g, trip } = L.relocateNow(S, Date.now()); // a trip that already came back is banked at today's output
  if (!g) return;
  ui.toast('New belt surveyed: ' + beltFor(S.runs).name + '. +1 survey point and +' + L.fmtPct(g * SURVEY_BONUS, 0) + ' bonus.', 4500);
  if (trip) ui.toast(trip.lost ? 'Your crew had come back empty-handed.' : 'Your returned expedition paid +' + L.fmt(trip.ore) + ' t and ' + trip.data + ' research data into the new run.', 4500);
  sounds.relocate();
  refresh(); save();
}

function onWipe() {
  S = L.fresh(Date.now());
  S.tutorial = true; // they know the game; no need to teach it again
  lastT = Date.now();
  ui.resetUpgradeList(); ui.resetAchList();
  scene.resetComet(Date.now());
  catchRun = 0; knownChapters = -1;
  native.cancelReminders();
  L.ensureDaily(S, new Date());
  refresh(); save();
  ui.toast('Save wiped. Fresh belt.');
  syncMusic();
  if (shopOn()) syncPurchases(false); // purchases live with the Google account, so bring owned items (Remove ads, boost) straight back
}

/* ---------- easter eggs: the secret swipe code switches on 8-bit mode for a minute ---------- */
const RETRO_MS = 60000;
let retroUntil = 0;
let secret = { i: 0, at: 0 };
const retroLeft = (now) => Math.max(0, retroUntil - now);
function setRetroMode(on) {
  document.documentElement.classList.toggle('retro', on);
  scene.setRetro(on);
  setRetro(on);
}
function startRetro() {
  const now = Date.now(), was = retroUntil > now;
  L.noteRetro(S); // the "Old School" commendation
  retroUntil = now + RETRO_MS;
  if (!was) setRetroMode(true);
  ui.toast('8-BIT MODE! Sixty seconds of pixels.', 3500);
  sounds.retroOn();
}
function endRetro() {
  retroUntil = 0;
  setRetroMode(false);
  sounds.retroOff();
  ui.toast('Back to full colour.');
}
function feedSecret(input) {
  const r = L.feedSecretCode(secret, input, Date.now());
  secret = r.state;
  if (r.done) startRetro();
}

function onTutorialDone() {
  if (S.tutorial) return;
  S.tutorial = true; save();
}

function onBuySkin(id) {
  const k = L.skinById(id);
  if (!L.buySkin(S, id)) return;
  sounds.buy();
  ui.toast(k.name + ' unlocked and worn.');
  refresh(); save();
}

function onWearSkin(slot, id) {
  if (!L.wearSkin(S, slot, id)) return;
  sounds.claim();
  refresh(); save();
}

function onClaimMission(i) {
  const g = L.claimMission(S, i);
  if (!g) return;
  ui.toast('Mission complete. +' + L.fmt(g) + ' t.');
  sounds.claim();
  refresh(); save();
}

let swapping = false;
/** Runs a mission swap: a free one goes straight through, a later one asks for a bonus ad first. */
async function trySwap(free, doSwap) {
  if (swapping) return;
  swapping = true;
  try {
    if (!free) {
      if (!rewardsOpen()) { ui.toast('More swaps need a bonus ad, and none is available right now.', 3500); return; }
      const res = await getReward();
      if (res !== 'rewarded') { ui.toast(res === 'closed' ? 'The ad was closed before it finished, so no swap.' : 'No ad available right now. Try again in a moment.', 3500); return; }
    }
    if (!doSwap()) return;
    ui.toast('Mission swapped.');
    sounds.install();
    refresh(); save();
  } finally { swapping = false; }
}
/** Replaces one unfinished daily mission. The first swap of the day is free. */
const onSwapMission = (i) => L.canSwap(S, i) && trySwap(L.swapIsFree(S), () => L.swapMission(S, i));
/** Replaces one unfinished weekly mission. The first swap of the week is free. */
const onSwapWeekly = (i) => L.canSwapWeekly(S, i) && trySwap(L.swapIsFreeWeekly(S), () => L.swapWeekly(S, i));

function onClaimWeekly(i) {
  const g = L.claimWeekly(S, i);
  if (!g) return;
  ui.toast('Weekly mission complete. +' + L.fmt(g) + ' t.');
  sounds.claim();
  refresh(); save();
}

function onClaimChest() {
  const g = L.claimChest(S, Date.now());
  if (!g) return;
  ui.toast('Daily cache opened. +' + L.fmt(g) + ' t and output ×' + FRENZY_MULT + ' for 60 s.', 4500);
  sounds.chest();
  refresh(); save();
}

function onClaimSupply() {
  const r = L.claimSupply(S, new Date());
  if (!r) return;
  ui.toast('Supply drop collected. +' + L.fmt(r.reward) + ' t. Streak: ' + r.streak + (r.streak === 1 ? ' day.' : ' days.') + (r.bonusSec ? ' Week complete: output ×' + FRENZY_MULT + ' for ' + r.bonusSec + ' s!' : ''), 4500);
  if (r.unlocked.length) ui.toast('Streak reward! New skin: ' + r.unlocked.map((k) => k.name).join(', ') + '. Wear it under Belt, Cosmetics.', 6000);
  sounds.supply();
  refresh(); save();
}

/** Sends the crew out. Returns true when a trip started (the panel closes on true). */
function onStartTrip(pick) {
  const now = Date.now();
  if (!L.startTrip(S, pick, now, Math.random())) return false;
  ui.toast('Expedition sent. Back in ' + L.fmtDur(Math.ceil(L.tripState(S, now).msLeft / 1000)) + '.', 3500);
  sounds.buy();
  refresh(); save();
  return true;
}

/** How far a claim fell, in words a player can read: 5%, 0.6%, or "a sliver". */
const cutText = (c) => (c >= 0.005 ? L.fmtPct(c, c >= 0.01 ? 0 : 1) : 'a sliver');

function onHireSecurity() {
  const r = L.hireSecurity(S);
  if (!r.ok) {
    if (S.rival.share > 0) ui.toast('Not enough ore to hire security.', 3000);
    return;
  }
  ui.toast('Security hired for ' + L.fmt(r.cost) + ' t. SIPHON\'s claim fell by ' + cutText(r.cut) + '.', 3500);
  sounds.buy();
  refresh(); save();
}

function onCollectTrip() {
  const r = L.collectTrip(S, Date.now());
  if (!r) return;
  ui.toast(r.lost
    ? 'The crew came back empty-handed. Better luck next trip.'
    : 'Expedition back: +' + L.fmt(r.ore) + ' t and ' + r.data + ' research data.' + (r.cut > 0 ? ' SIPHON\'s claim fell by ' + cutText(r.cut) + '.' : ''), 4500);
  if (!r.lost) sounds.claim();
  refresh(); save();
}

const podInfo = (now) => (rewardsOpen() ? { reward: L.podReward(S), waitMs: L.podWaitMs(S, now), free: L.adsRemoved(S) } : null);

async function onWatchPod() {
  if (!rewardsOpen() || L.podWaitMs(S, Date.now()) > 0) return;
  const res = await getReward();
  if (res === 'rewarded') {
    const g = L.claimPod(S, Date.now());
    if (g) ui.toast('Cargo pod! +' + L.fmt(g) + ' t.', 3500);
    sounds.comet();
    refresh(); save();
  } else if (res === 'closed') {
    ui.toast('The ad was closed before it finished, so no pod.', 3500);
  } else {
    ui.toast('No ad available right now. Try again in a moment.', 3500);
  }
}

/* ---------- shop ---------- */
let purchasing = false;

function announce(p, r) {
  if (r.restored) ui.toast(p.name + ' is already yours. Restored.', 3500);
  else if (p.id === 'remove_ads') ui.toast('Ads removed. Thank you! The ad bonuses are now free.', 4500);
  else if (p.id === 'starter_bundle') ui.toast('Starter bundle! +' + L.fmt(r.ore) + ' t and output ×' + FRENZY_MULT + ' for ' + r.frenzy + ' s.', 4500);
  else if (p.id === 'boost_25') ui.toast('Prospector boost active: +25% to all output and taps.', 4500);
  else ui.toast(p.name + ': +' + L.fmt(r.ore) + ' t delivered.', 4000);
  if (!r.restored) sounds.chest();
}

async function onBuyProduct(p) {
  if (purchasing) return;
  purchasing = true; refresh();
  try {
    const res = await store.purchase(p);
    if (res.status === 'cancelled') return;
    if (res.status !== 'purchased') {
      ui.toast('The purchase did not complete. If you were charged, tap Restore purchases.', 5000);
      return;
    }
    const r = L.applyPurchase(S, res.productId, res.orderId, Date.now());
    await save(); // persist the reward before telling Play the pack is used up
    if (p.kind === 'pack') await store.finishPack(res.token);
    if (p.id === 'remove_ads' && !r.restored) { ads.hideBanner(); }
    announce(p, r);
  } finally {
    purchasing = false; refresh();
  }
}

/** Reconciles with Google Play: restores owned one-time items and delivers packs that were paid for but not yet granted. */
async function syncPurchases(manual) {
  const held = await store.ownedPurchases();
  let news = 0;
  for (const o of held) {
    const p = L.productById(o.productId);
    if (!p) continue;
    if (p.kind === 'pack') {
      const r = L.applyPurchase(S, p.id, o.orderId, Date.now());
      await save();
      await store.finishPack(o.token);
      if (!r.restored) { announce(p, r); news++; }
    } else if (!L.owns(S, p.id)) {
      L.restoreOwned(S, p.id);
      if (p.id === 'remove_ads') ads.hideBanner();
      news++;
    }
  }
  if (news) { await save(); refresh(); }
  if (manual) ui.toast(news ? 'Purchases restored.' : 'Nothing new to restore.', 3500);
}

function onToggleSound() { S.sound = !S.sound; refresh(); save(); }
function onToggleHaptics() { S.haptics = !S.haptics; refresh(); save(); if (S.haptics) native.impact(true); } // a buzz confirms it is on

/* Background music plays only while the app is on screen and Music is on. */
function syncMusic() { if (S.music && !paused) startMusic(); else stopMusic(); }
function onToggleMusic() { S.music = !S.music; syncMusic(); refresh(); save(); }

async function onToggleNotify() {
  if (S.notify) {
    S.notify = false;
    native.cancelReminders();
  } else if (await native.requestNotifyPermission()) {
    S.notify = true;
    ui.toast('Reminders on. You will hear about supply drops, a full hold and a ready cargo pod.');
  } else {
    ui.toast('Notifications are not allowed. Turn them on in system settings first.', 4500);
  }
  refresh(); save();
}

/* ---------- lifecycle ---------- */
function onHide() {
  paused = true;
  stopMusic();
  const now = Date.now();
  L.settleTrip(S, now);
  S.last = now;
  save();
  if (S.notify) {
    const podAt = rewardsOpen() && L.podWaitMs(S, now) > 0 ? S.podReadyAt : 0; // only remind while the pod is cooling down
    const tripAt = S.expedition && S.expedition.endsAt > now ? S.expedition.endsAt : 0; // only remind while a trip is still out
    native.scheduleReminders(now, L.fleetCount(S) > 0, podAt, tripAt);
  }
}

function onShow() {
  const now = Date.now();
  paused = false;
  native.cancelReminders();
  lastT = S.last;
  tick(now); // under a minute away earns at full rate, longer earns offline rate (same as the reference)
  prevDraw = now;
  syncMusic();
  refresh();
  requestAnimationFrame(frame);
}

/* ---------- loop ---------- */
let prevDraw = Date.now();
function frame() {
  if (paused) return;
  const now = Date.now();
  tick(now);
  const dt = Math.min(0.05, (now - prevDraw) / 1000);
  prevDraw = now;
  ui.updateOre(S);
  scene.updateComet(dt, now);
  if (scene.ready()) scene.draw(dt);
  requestAnimationFrame(frame);
}

/* ---------- splash ---------- */
const BOOT_MIN_MS = 1200; // the splash stays at least this long after the page starts, so it does not just flash
function hideBoot() {
  const el = document.getElementById('boot');
  if (!el) return;
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 700); }, Math.max(0, BOOT_MIN_MS - performance.now()));
}
setTimeout(hideBoot, 6000); // even if starting up fails, the splash never covers the screen for good

/* ---------- boot ---------- */
async function boot() {
  const loaded = await loadState(Date.now());
  if (loaded) S = loaded;

  ui = createUI({
    getState: () => S,
    retroLeft: () => retroLeft(Date.now()),
    onBuy, onBuyUp, onClaimMission, onClaimWeekly, onSwapMission, onSwapWeekly, rewardsOpen, onClaimChest, onClaimSupply, onStartTrip, onCollectTrip, onHireSecurity, onClaimAch, onBuySkin, onWearSkin, onTutorialDone, onRelocate, onWipe, onToggleSound, onToggleHaptics, onToggleMusic,
    onOpenJournal: () => { S.journalSeen = L.journalCount(S); save(); refresh(); },
    onToggleNotify: native.isNative() ? onToggleNotify : null,
    onRefresh: refresh,
    podInfo, onWatchPod,
    priceOf: store.priceOf, onBuyProduct, onRestore: () => syncPurchases(true), isBusy: () => purchasing,
    onOpenAdPrivacy: native.isNative() ? () => ads.openPrivacyOptions() : null,
    version: 'Version ' + __APP_VERSION__,
  });
  ui.init();
  if (PRIVACY_URL) { const a = $('privacy-web'); a.href = PRIVACY_URL; a.hidden = false; } // the web copy, linked from the in-app policy
  setTimeout(() => import('@fontsource/press-start-2p/400.css'), 4000); // the 8-bit mode font, fetched quietly in the background

  const cv = $('cv');
  scene = createScene(cv, {
    reduced: REDUCED,
    flyerRate: () => L.flyerRate(new Date()),
    frenzyOn: () => L.frenzyOn(S, Date.now()),
    fleet: () => S.owned,
    look: () => S.look,
    belt: () => S.runs,
    rivalShare: () => S.rival.share,
    onCometSpawn: (kind) => (kind === 'ship' ? sounds.shipSpawn() : kind === 'duck' ? sounds.duckSpawn() : sounds.cometSpawn()),
    onCometPing: (kind) => (kind === 'ship' ? sounds.shipPing() : kind === 'duck' ? sounds.duckPing() : sounds.cometPing()),
    onCometMissed: () => { catchRun = 0; }, // letting one pass breaks the run of catches
  });
  let gesture = null;
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    gesture = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* not every browser captures */ }
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (scene.hitComet(x, y)) catchComet(); else doTap(x, y);
  });
  // A swipe (up, down, left or right) or a tap on the asteroid feeds the secret code.
  cv.addEventListener('pointerup', (e) => {
    if (!gesture || gesture.id !== e.pointerId) return;
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    gesture = null;
    if (Math.hypot(dx, dy) < 48) feedSecret('t');
    else feedSecret(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u'));
  });
  cv.addEventListener('pointercancel', () => { gesture = null; });
  // On a keyboard: the arrow keys, then B and A.
  const KEY_CODE = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', b: 't', B: 't', a: 't', A: 't' };
  window.addEventListener('keydown', (e) => { if (KEY_CODE[e.key]) feedSecret(KEY_CODE[e.key]); });
  cv.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const [w, h] = scene.size();
      doTap(w / 2 + (Math.random() - 0.5) * 40, h / 2);
    } else if (e.key === 'c' || e.key === 'C') catchComet();
  });
  // Browsers and Android only allow audio after a touch, so the music starts with the first one.
  document.addEventListener('pointerdown', syncMusic, { once: true });
  new ResizeObserver(scene.resize).observe(cv);
  scene.resize();

  native.watchLifecycle(onHide, onShow);
  native.watchBackButton(ui.activeTab, () => { ui.selectTab('fleet'); refresh(); }, ui.closeOverlay);
  native.setupChrome();

  const now = Date.now();
  lastT = now; prevDraw = now;
  const away = (now - S.last) / 1000;
  if (away > 60) offline(away);
  L.ensureDaily(S, new Date(now));
  if (L.canSupply(S, new Date(now))) ui.toast('Your daily supply drop is ready on the Goals tab.', 4500);
  const evNow = L.activeEvent(new Date(now));
  if (evNow) ui.toast('Event: ' + evNow.name + '. ' + evNow.desc, 5000);
  refresh();
  if (!S.tutorial) ui.showTutorial(); // first launch only
  hideBoot();

  // Store first (it can restore "Remove ads" on a new phone), then ads. None of this blocks play; failure just hides the buttons.
  (async () => {
    if (shopOn()) {
      await store.initStore();
      ui.setShopVisible(store.storeAvailable() || native.isNative()); // on Android always show it; items read "Unavailable" until Play has them
      await syncPurchases(false);
    }
    if (!L.adsRemoved(S)) {
      await ads.initAds();
      if (!L.adsRemoved(S)) await ads.showBanner();
      ui.setAdPrivacy(ads.needsPrivacyOptions());
    }
    if (pendingDouble) offerDouble(pendingDouble);
    refresh();
  })();

  setInterval(() => { if (!paused) refresh(); }, 250);
  setInterval(() => { if (!paused) save(); }, SAVE_EVERY_MS);
  requestAnimationFrame(frame);
}

boot();
