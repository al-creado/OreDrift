/* DOM building and updating: HUD, tabs, cards, goals, toasts. Reads state, never changes rules. */
import { GENS, UPS, ACHS, MILESTONES, FRENZY_MULT, PRODUCTS, ACH_GROUPS, TIER_NAMES, RANKS, JOURNAL, SKINS, SKIN_SLOTS, TRIPS, TRIP_RISKY, RIVAL } from './data.js';
import * as L from './logic.js';
import { beltFor, skinRockColors } from './belts.js';
import { icon, chip, MISSION_ICON } from './icons.js';
import policyHtml from '../docs/index.html?raw'; // the hosted privacy policy page: one file feeds the web page and this in-app copy

const $ = (id) => document.getElementById(id);
const setText = (el, s) => { if (el.textContent !== s) { el.textContent = s; el.__h = undefined; } }; // setHtml's cache must not outlive a text write, or a later setHtml of the old markup would be skipped
const setHtml = (el, html) => { if (el.__h !== html) { el.__h = html; el.innerHTML = html; } }; // only touches the DOM when the markup changed

/**
 * h: { getState(), onBuy(gen, mode), onBuyUp(up), onClaimMission(i), onSwapMission(i), onClaimWeekly(i), onSwapWeekly(i), rewardsOpen(), onClaimChest(), onClaimSupply(),
 *      onRelocate(), onWipe(), onToggleSound(), onToggleMusic(), onToggleNotify?(), version?,
 *      podInfo(now) -> null | { reward, waitMs, free }, onWatchPod(), onOpenAdPrivacy?(),
 *      priceOf(id), onBuyProduct(product), onRestore(), isBusy(), onOpenJournal(), onStartTrip({ trip, risky, bias, contested }), onCollectTrip(), onHireSecurity() }
 */
export function createUI(h) {
  let buyMode = 1;
  let activeTab = 'fleet';
  const S = () => h.getState();

  /* ---------- toast queue ---------- */
  let toastTimer = 0, toastBusy = false;
  const toastQ = [];
  function toast(msg, ms) {
    if (toastQ.length >= 4) toastQ.shift();
    toastQ.push([msg, ms || 3200]);
    if (!toastBusy) nextToast();
  }
  function nextToast() {
    const t = $('toast'), n = toastQ.shift();
    clearTimeout(toastTimer);
    if (!n) { toastBusy = false; t.hidden = true; return; }
    toastBusy = true; t.textContent = n[0]; t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    toastTimer = setTimeout(nextToast, toastQ.length ? Math.min(n[1], 3500) : n[1]);
  }

  /* ---------- the Captain's journal ---------- */
  function buildJournal(s, seen) {
    const host = $('jbody'); host.textContent = '';
    JOURNAL.forEach((c, i) => {
      const open = i < L.journalCount(s); // chapters open in order
      const el = document.createElement('article'); el.className = 'chapter' + (open ? '' : ' locked');
      const med = document.createElement('span'); med.className = 'jmed'; med.setAttribute('aria-hidden', 'true');
      if (open) med.textContent = String(i + 1); else med.innerHTML = icon('lock', 20);
      const box = document.createElement('div');
      const title = document.createElement('h3'); title.textContent = open ? c.title : 'Locked';
      if (open && i >= seen) { const n = document.createElement('span'); n.className = 'newpill'; n.textContent = 'New'; title.appendChild(n); }
      const num = document.createElement('p'); num.className = 'jnum'; num.textContent = 'Chapter ' + (i + 1);
      box.append(title, num);
      const top = document.createElement('div'); top.className = 'jtop'; top.append(med, box); el.appendChild(top);
      if (open) c.text.forEach((t) => { const p = document.createElement('p'); p.textContent = t; el.appendChild(p); });
      else { const r = document.createElement('p'); r.className = 'jreq'; r.innerHTML = chip('lock', L.journalLockedReq(s, i), 'dim', 14); el.appendChild(r); }
      host.appendChild(el);
    });
  }
  function openJournal() {
    const s = S();
    buildJournal(s, s.journalSeen); // chapters not seen before carry a NEW pill
    $('journal').hidden = false; $('jbody').scrollTop = 0;
    h.onOpenJournal(); // marks everything unlocked as seen
  }
  /** Returns true if the journal was open (so the back button knows it handled the press). */
  function closeJournal() {
    if ($('journal').hidden) return false;
    $('journal').hidden = true;
    return true;
  }

  /* ---------- privacy policy (the same text as the hosted page) ---------- */
  let policyBuilt = false;
  function openPolicy() {
    if (!policyBuilt) {
      const doc = new DOMParser().parseFromString(policyHtml, 'text/html');
      const title = doc.body.querySelector('h1'); if (title) title.remove(); // the overlay has its own heading
      doc.body.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
      $('policy-body').innerHTML = doc.body.innerHTML;
      policyBuilt = true;
    }
    $('policy').hidden = false; $('policy-body').scrollTop = 0;
    $('policy-close').focus();
  }
  /** Returns true if the policy was open (so the back button knows it handled the press). */
  function closePolicy() {
    if ($('policy').hidden) return false;
    $('policy').hidden = true;
    return true;
  }

  /* ---------- commendation banner ---------- */
  // Tier colours: Bronze, Silver, Gold, Platinum, each with a matching soft glow.
  const TIER_LOOK = [['#d58a5a', 'rgba(213,138,90,.45)'], ['#c3cadb', 'rgba(195,202,219,.4)'], ['#f2c14e', 'rgba(242,193,78,.5)'], ['#8fe3ff', 'rgba(143,227,255,.45)']];
  const achQ = [];
  let achBusy = false, achTimer = 0, achShown = null; // achShown: the banner item on screen right now
  const ACH_SHOW_MS = 4200;

  /** item: { kicker, name, tier (1..5), sub?, reward, chain? } (chain: the commendation chain a tap on the banner opens) */
  function achPop(item) {
    if (achQ.length >= 8) achQ.shift();
    achQ.push(item);
    if (!achBusy) nextAchPop();
  }
  function nextAchPop() {
    const pop = $('achpop'), item = achQ.shift();
    achShown = item || null;
    clearTimeout(achTimer);
    if (!item) {
      achBusy = false; pop.classList.remove('show');
      achTimer = setTimeout(() => { if (!achBusy) pop.hidden = true; }, 600);
      return;
    }
    achBusy = true;
    const t = Math.min(4, item.tier || 1), look = TIER_LOOK[t - 1];
    pop.style.setProperty('--tier', look[0]); pop.style.setProperty('--glow', look[1]);
    $('achpop-kicker').textContent = item.kicker;
    $('achpop-name').textContent = item.name;
    $('achpop-tier').textContent = item.many ? '' : TIER_NAMES[t - 1];
    $('achpop-sub').textContent = item.sub || '';
    $('achpop-reward').textContent = item.reward;
    pop.hidden = false;
    pop.classList.remove('show'); void pop.offsetWidth; // restart the slide-in
    pop.classList.add('show');
    achTimer = setTimeout(hideAchPop, ACH_SHOW_MS);
  }
  function hideAchPop() {
    clearTimeout(achTimer);
    $('achpop').classList.remove('show');
    achTimer = setTimeout(nextAchPop, 450); // let it slide out before the next one comes in
  }

  /* ---------- welcome back ---------- */
  const welcomeOpen = () => !$('welcome').hidden;
  /** info: { sec, gain, capped }. The ore is already in the hold; this only reports it. */
  function showWelcome(info) {
    setText($('wel-ore'), '+' + L.fmt(info.gain) + ' t');
    setText($('wel-away'), L.fmtDur(info.sec));
    setText($('wel-hold'), info.capped ? 'Full after 8 h' : 'Not full');
    setText($('wel-note'), info.capped
      ? 'Your hold was full after 8 hours, so the rest of your time away did not count.' + (h.onToggleNotify ? ' Turn on Reminders in Settings on the Belt tab to hear when it fills.' : '')
      : 'Your fleet mines at half rate while you are away, for up to 8 hours.');
    $('wel-double').hidden = true;
    $('welcome').hidden = false;
    $('wel-ok').focus();
  }
  /** Shows (label + handler) or hides (null) the optional "double it" button. Returns false when the card is not open. */
  function setWelcomeOffer(label, onGo) {
    if (!welcomeOpen()) return false;
    const b = $('wel-double');
    b.hidden = !label;
    if (label) { setText(b, label); b.onclick = onGo; }
    return true;
  }
  function welcomeDoubled(total) {
    if (!welcomeOpen()) return;
    setText($('wel-ore'), '+' + L.fmt(total) + ' t');
    setText($('wel-note'), 'Bonus claimed: your offline earnings were doubled.');
    $('wel-double').hidden = true;
  }
  /** Returns true if the card was open (so the back button knows it handled the press). */
  function closeWelcome() {
    if (!welcomeOpen()) return false;
    $('welcome').hidden = true;
    return true;
  }
  /* ---------- how to play: four short steps ---------- */
  const TUTORIAL = [
    { icon: 'tap', title: 'Mine', text: 'Tap the asteroid to mine ore.' },
    { icon: 'fleet', title: 'Hire', text: 'Spend ore on vessels in Fleet. They keep mining while you are away.' },
    { icon: 'goals', title: 'Collect', text: 'Catch comets and ships. Claim daily rewards in Goals.' },
    { icon: 'belt', title: 'Relocate', text: 'Reset in Belt for permanent bonuses and new skins.' },
  ];
  let tutStep = 0;
  const tutorialOpen = () => !$('tutor').hidden;
  function renderTutorial() {
    const t = TUTORIAL[tutStep], last = tutStep === TUTORIAL.length - 1;
    setText($('tut-kicker'), tutStep === 0 ? 'Welcome to the Drift' : "Captain's orders");
    $('tut-ico').innerHTML = icon(t.icon, 38);
    setText($('tut-title'), t.title); setText($('tut-text'), t.text);
    $('tut-dots').querySelectorAll('span').forEach((d, i) => d.classList.toggle('on', i === tutStep));
    setText($('tut-next'), last ? 'Start mining' : 'Next');
    $('tut-skip').hidden = last;
    $('tut-next').focus();
  }
  function showTutorial() {
    tutStep = 0;
    $('tut-dots').innerHTML = TUTORIAL.map(() => '<span></span>').join('');
    $('tutor').hidden = false;
    renderTutorial();
  }
  /** Returns true if the card was open (so the back button knows it handled the press). */
  function closeTutorial() {
    if (!tutorialOpen()) return false;
    $('tutor').hidden = true;
    h.onTutorialDone();
    return true;
  }
  const closeOverlay = () => closeTutorial() || closePolicy() || closeWelcome() || closeXp() || closeJournal();

  /* ---------- expeditions: a card on the Fleet tab and a panel to plan a trip ---------- */
  const xpPick = { trip: 'sweep', risky: false, bias: 'balanced', contested: false };
  const xpTripEls = {};
  const TRIP_SHORT = { survey: 'Survey', sweep: 'Sweep', haul: 'Haul' };
  function buildXp() {
    const host = $('xp-trips'); host.textContent = '';
    TRIPS.forEach((t) => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'tile';
      el.innerHTML = icon('fleet', 28) + '<b>' + (TRIP_SHORT[t.id] || t.name) + '</b><span class="chips"></span>';
      el.addEventListener('click', () => { xpPick.trip = t.id; updateXpPanel(S()); });
      host.appendChild(el); xpTripEls[t.id] = { root: el, chips: el.querySelector('.chips') };
    });
    const opt = (sel, v, html) => { $(sel).querySelector('[data-v="' + v + '"]').innerHTML = html; };
    opt('xp-where', 'open', icon('stars', 26) + 'Open space');
    opt('xp-risk', 'safe', icon('shield', 26) + 'Safe');
    opt('xp-risk', 'risky', icon('die', 26) + 'Risky<span class="lostbadge">' + Math.round(TRIP_RISKY.loseChance * 100) + '% lost</span>');
    opt('xp-bias', 'ore', icon('ore', 26) + 'Ore');
    opt('xp-bias', 'balanced', icon('scale', 26) + 'Mix');
    opt('xp-bias', 'data', icon('data', 26) + 'Data');
    $('xp-risk').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { xpPick.risky = b.dataset.v === 'risky'; updateXpPanel(S()); }));
    $('xp-bias').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { xpPick.bias = b.dataset.v; updateXpPanel(S()); }));
    $('xp-where').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { xpPick.contested = b.dataset.v === 'contested'; updateXpPanel(S()); }));
    $('xp-help-btn').innerHTML = icon('help', 16);
    $('xp-help-btn').addEventListener('click', () => { const open = $('xp-help').hidden; $('xp-help').hidden = !open; $('xp-help-btn').setAttribute('aria-expanded', String(open)); });
    $('rv-btn').addEventListener('click', () => h.onHireSecurity());
    $('rv-ico').innerHTML = icon('vortex', 28); $('rv-help-btn').innerHTML = icon('help', 16);
    $('rv-help-btn').addEventListener('click', () => { const open = $('rv-help').hidden; $('rv-help').hidden = !open; $('rv-help-btn').setAttribute('aria-expanded', String(open)); });
    $('xp-go').addEventListener('click', () => { if (h.onStartTrip({ ...xpPick })) closeXp(); });
    $('xp-close').addEventListener('click', closeXp);
    $('xp-btn').addEventListener('click', () => {
      const st = L.tripState(S(), Date.now());
      if (st.phase === 'back') h.onCollectTrip(); else if (st.phase === 'idle') openXp();
    });
  }
  function openXp() {
    if (!L.expeditionsUnlocked(S())) return;
    updateXpPanel(S());
    $('xp-panel').hidden = false; $('xp-panel').querySelector('.jbody').scrollTop = 0;
    $('xp-close').focus();
  }
  /** Returns true if the panel was open (so the back button knows it handled the press). */
  function closeXp() {
    if ($('xp-panel').hidden) return false;
    $('xp-panel').hidden = true;
    return true;
  }
  function updateXpPanel(s) {
    const away = !!s.expedition;
    TRIPS.forEach((t) => {
      const c = xpTripEls[t.id], r = L.tripReward(s, t, xpPick.risky, xpPick.bias, xpPick.contested), on = xpPick.trip === t.id;
      setHtml(c.chips, chip('clock', t.hours + 'h', 'dim') + chip('ore', L.fmt(r.ore)) + chip('data', String(r.data)));
      c.root.setAttribute('aria-pressed', String(on));
      c.root.setAttribute('aria-label', t.name + ', ' + t.hours + ' hours, about ' + L.fmt(r.ore) + ' ore and ' + r.data + ' research data');
    });
    const mark = (sel, fn) => $(sel).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(fn(b.dataset.v))));
    // Contested costs reward (ore and data) and pushes SIPHON back; show both so it can be compared with Hire (shield, cut)
    const push = Math.round((xpPick.risky ? RIVAL.contestedCut.risky : RIVAL.contestedCut.safe) * 100), pay = Math.round((1 - RIVAL.contestedPay) * 100);
    setHtml($('xp-where').querySelector('[data-v="contested"]'), icon('vortex', 26) + 'Contested<span class="chips">' + chip('shield', '-' + push + '%', '', 12)
      + '<span class="chip dim">' + icon('ore', 12) + icon('data', 12) + '-' + pay + '%</span></span>');
    mark('xp-where', (v) => (v === 'contested') === xpPick.contested);
    mark('xp-risk', (v) => (v === 'risky') === xpPick.risky);
    mark('xp-bias', (v) => v === xpPick.bias);
    const trip = L.tripById(xpPick.trip), r = L.tripReward(s, trip, xpPick.risky, xpPick.bias, xpPick.contested);
    setHtml($('xp-data'), chip('data', s.data + ' data', '', 16));
    setHtml($('xp-sum'), chip('clock', trip.hours + ' h', '', 16) + chip('ore', L.fmt(r.ore), '', 16) + chip('data', String(r.data), '', 16) + (xpPick.risky ? chip('die', Math.round(TRIP_RISKY.loseChance * 100) + '%', 'dim', 16) : ''));
    const go = $('xp-go'); go.disabled = away; setText(go, away ? 'Out' : 'Send');
    go.setAttribute('aria-label', away ? 'A trip is already out' : 'Send expedition');
  }
  function updateRival(s) {
    const sect = $('rv-sect'), on = L.rivalActive(s);
    sect.hidden = !on;
    if (!on) return;
    const share = s.rival.share, cost = L.securityCost(s), cut = Math.min(share, RIVAL.securityCut), loss = 1 - L.rivalMult(s);
    setHtml($('rv-chip'), loss >= 0.0005 ? chip('ore', '-' + L.fmtPct(loss, 1)) : '');
    $('rv-meter').setAttribute('aria-label', "SIPHON's share of this belt: " + L.fmtPct(share, share >= 0.01 ? 0 : 1));
    setFill($('rv-fill'), share / RIVAL.max * 100);
    const prev = $('rv-prev'), pl = (share - cut) / RIVAL.max * 100, pw = cut / RIVAL.max * 100; // a faint stripe: where the share would fall to
    if (prev.style.left !== pl + '%') prev.style.left = pl + '%';
    if (prev.style.width !== pw + '%') prev.style.width = pw + '%';
    const cutText = cut >= 0.005 ? '-' + L.fmtPct(cut, cut >= 0.01 ? 0 : 1) : '-<1%';
    const can = share > 0 && s.ore >= cost, btn = $('rv-btn');
    setHtml($('rv-bn'), icon('shield', 14) + cutText);
    setHtml($('rv-bc'), icon('ore', 14) + L.fmt(cost));
    btn.disabled = !can; btn.classList.toggle('can', can);
    btn.setAttribute('aria-label', 'Hire security: cuts SIPHON\'s claim by ' + cutText.slice(1) + ', costs ' + L.fmt(cost) + ' ore');
  }
  function updateXp(s, now) {
    const sect = $('xp-sect'), open = L.expeditionsUnlocked(s);
    sect.hidden = !open;
    if (!open) return;
    const st = L.tripState(s, now), c = { btn: $('xp-btn'), bn: $('xp-bn'), bc: $('xp-bc') }, ring = $('xp-ring');
    let name, chips = '', label, p = 0, full = false, timer = '', ico = 'fleet';
    if (st.phase === 'idle') {
      name = 'Expeditions'; chips = chip('data', String(s.data)); label = 'Research data ' + s.data;
      setBtn(c, true, 'Plan', '');
    } else if (st.phase === 'away') {
      name = st.trip.name; p = (1 - st.msLeft / (st.trip.hours * 3600 * 1000)) * 100; timer = L.fmtShort(st.msLeft / 1000);
      chips = (st.risky ? chip('die', '', 'dim') : '') + (st.contested ? chip('vortex', '', 'dim') : '') + chip('data', String(s.data));
      label = st.trip.name + (st.risky ? ', risky' : '') + (st.contested ? ', contested' : '') + ', back in ' + timer + '. Research data ' + s.data;
      setBtn(c, false, 'Away', '');
    } else if (st.lost) {
      name = 'Empty-handed'; p = 100; ico = 'crate'; chips = chip('die', 'lost', 'dim'); label = st.trip.name + ': the crew came back empty-handed';
      setBtn(c, true, 'Collect', '');
    } else {
      const r = L.tripReward(s, st.trip, st.risky, s.expedition.bias, st.contested);
      name = 'Back!'; p = 100; full = true; ico = 'crate'; chips = chip('ore', '+' + L.fmt(r.ore)) + chip('data', '+' + r.data);
      label = st.trip.name + ' is back: ' + L.fmt(r.ore) + ' ore and ' + r.data + ' research data';
      setBtn(c, true, 'Collect', '');
    }
    setText($('xp-name'), name);
    setHtml($('xp-chips'), chips); $('xp-chips').setAttribute('aria-label', label);
    ring.style.setProperty('--p', p.toFixed(1)); ring.classList.toggle('full', full);
    $('xp-ringt').hidden = !timer; setText($('xp-ringt'), timer);
    $('xp-ringico').hidden = !!timer; setHtml($('xp-ringico'), timer ? '' : icon(ico, 26));
    if (!$('xp-panel').hidden) updateXpPanel(s);
  }

  /* ---------- fleet ---------- */
  const cards = {};
  function buildFleet() {
    const host = $('fleet'); host.textContent = '';
    GENS.forEach((g) => {
      const el = document.createElement('article'); el.className = 'vcard';
      el.innerHTML = '<div class="ring" style="--p:0"><span class="rn" aria-hidden="true"></span></div><div class="vbody"><h3></h3><p class="vflav"></p><div class="chips" role="group"></div></div><button class="buy" type="button"><span class="bn"></span><span class="bc"></span></button>';
      const c = {
        root: el, ring: el.querySelector('.ring'), rn: el.querySelector('.rn'), name: el.querySelector('h3'), flav: el.querySelector('.vflav'),
        chips: el.querySelector('.chips'), btn: el.querySelector('.buy'), bn: el.querySelector('.bn'), bc: el.querySelector('.bc'),
      };
      c.btn.addEventListener('click', () => h.onBuy(g, buyMode));
      host.appendChild(el); cards[g.id] = c;
    });
  }
  function updateFleet(s) {
    let lockShown = false;
    const pm = L.prodMult(s);
    GENS.forEach((g, i) => {
      const c = cards[g.id];
      if (L.revealed(s, g, i)) {
        c.root.hidden = false; c.btn.hidden = false;
        const r = L.vesselRing(s, g), each = g.rate * L.milestoneMult(r.n || 1) * pm, total = r.n * each;
        const q = L.buyQty(s, g, buyMode), cost = L.bulkCost(s, g, q), belt = L.vesselNeedsBelt(s, g), can = !belt && s.ore >= cost;
        c.root.classList.toggle('locked', belt);
        setText(c.name, g.name);
        const ring = c.ring;
        if (belt) { // waiting for the first relocation
          ring.style.setProperty('--p', '0'); ring.classList.remove('full'); ring.classList.add('plain');
          setHtml(c.rn, icon('lock', 22));
          setText(c.flav, ''); c.flav.hidden = true;
          setHtml(c.chips, chip('belt', 'relocate', 'dim'));
          c.chips.setAttribute('aria-label', g.name + ' needs a new belt. Relocate once to unlock.');
          setHtml(c.bn, icon('lock', 16)); setHtml(c.bc, '');
          c.btn.setAttribute('aria-label', g.name + ' is locked until you relocate');
        } else {
          ring.classList.remove('plain'); ring.classList.toggle('full', r.maxed);
          ring.style.setProperty('--p', r.progress.toFixed(1));
          setHtml(c.rn, '<b class="d' + Math.min(4, String(r.n).length) + '">' + r.n + '</b>' + (r.maxed ? '' : '<small>/' + r.next + '</small>'));
          const fresh = r.n === 0; // the one-line description is only for a vessel you have not met yet
          c.flav.hidden = !fresh; setText(c.flav, fresh ? g.desc : '');
          setHtml(c.chips, fresh ? chip('bolt', L.fmt(each) + '/s each', 'dim') : chip('bolt', L.fmt(total) + '/s') + (r.maxed ? chip('star', 'maxed', 'dim') : ''));
          c.chips.setAttribute('aria-label', g.name + ': ' + r.n + ' owned, ' + L.fmt(each) + ' ore per second each' + (r.n ? ', ' + L.fmt(total) + ' in total' : '') + (r.maxed ? ', all doublings earned' : ', output doubles at ' + r.next + ' owned'));
          setText(c.bn, '×' + q); setHtml(c.bc, icon('ore', 14) + L.fmt(cost));
          c.btn.setAttribute('aria-label', 'Buy ×' + q + ' ' + g.name + ' for ' + L.fmt(cost) + ' ore');
        }
        c.btn.disabled = !can; c.btn.classList.toggle('can', can);
      } else if (!lockShown) { // the next vessel, still a secret
        lockShown = true;
        const need = g.base * 0.4;
        c.root.hidden = false; c.btn.hidden = true; c.root.classList.add('locked');
        c.ring.classList.remove('full', 'plain'); // the arc fills as you mine toward revealing it
        c.ring.style.setProperty('--p', Math.max(0, Math.min(100, s.total / need * 100)).toFixed(1));
        setText(c.name, 'Unknown vessel');
        setHtml(c.rn, '<b>?</b>'); c.flav.hidden = true; setText(c.flav, '');
        setHtml(c.chips, chip('ore', L.fmt(need), 'dim') + chip('lock', 'this run', 'dim'));
        c.chips.setAttribute('aria-label', 'Unknown vessel. Mine ' + L.fmt(need) + ' ore this run to reveal it.');
      } else c.root.hidden = true;
    });
  }

  /* ---------- upgrades ---------- */
  let upKey = '', upEls = {}, upNext = null; // upNext: the unknown-upgrade card's ring, which fills every tick as you mine
  const UPS_SHOWN = 6; // the cheapest few; the rest wait their turn so the list stays easy to scan
  function updateUps(s) {
    const ready = L.visibleUps(s), vis = ready.slice(0, UPS_SHOWN), waiting = ready.length - vis.length, installed = L.upCount(s), nx = L.nextUpgrade(s);
    const key = vis.map((u) => u.id).join(',') + '|' + installed + '|' + waiting + '|' + (nx ? nx.up.id : '') + '|' + s.runs;
    const host = $('ups');
    if (key !== upKey) {
      upKey = key; upEls = {}; upNext = null; host.textContent = '';
      const FX_ICON = { tap: 'tap', fleet: 'bolt', link: 'link' };
      const card = (o) => { // the shared card: an icon tile or ring, a name, chips, and an optional button
        const el = document.createElement('article'); el.className = 'vcard' + (o.locked ? ' locked' : '');
        el.innerHTML = '<div class="ring ' + (o.ringCls || 'plain') + '" style="--p:' + (o.p || 0).toFixed(1) + '"><span class="rn" aria-hidden="true">' + o.ring + '</span></div><div class="vbody"><h3></h3><div class="chips" role="group"></div></div>';
        el.querySelector('h3').textContent = o.name; const ch = el.querySelector('.chips'); ch.innerHTML = o.chips; ch.setAttribute('aria-label', o.label);
        if (o.btn) el.appendChild(o.btn);
        return el;
      };
      vis.forEach((u) => {
        const fx = L.upEffect(u), belt = L.upgradeNeedsBelt(s, u);
        const b = document.createElement('button'); b.type = 'button'; b.className = 'buy';
        if (belt) { b.innerHTML = '<span class="bn">' + icon('lock', 16) + '</span>'; b.setAttribute('aria-label', u.name + ' is locked until you relocate'); }
        else {
          b.innerHTML = '<span class="bn">Install</span><span class="bc">' + icon('ore', 14) + L.fmt(u.cost) + '</span>';
          b.setAttribute('aria-label', 'Install ' + u.name + ' for ' + L.fmt(u.cost) + ' ore');
        }
        b.addEventListener('click', () => h.onBuyUp(u));
        host.appendChild(card({ locked: belt, ring: icon(FX_ICON[fx.kind], 24), name: u.name, chips: chip('', fx.label) + (belt ? chip('belt', 'relocate', 'dim') : ''), label: u.name + ': ' + u.desc + (belt ? ' Needs a new belt. Relocate once to unlock.' : ''), btn: b }));
        upEls[u.id] = b;
      });
      if (waiting) {
        const w = document.createElement('div'); w.className = 'foot chips'; w.innerHTML = chip('ups', '+' + waiting, 'dim');
        w.setAttribute('role', 'group'); w.setAttribute('aria-label', waiting + ' more ' + (waiting === 1 ? 'upgrade is' : 'upgrades are') + ' ready. They show up as you install these.');
        host.appendChild(w);
      }
      if (nx) { // a hint of what comes next, like the unknown vessel on the Fleet tab
        const el = card({ locked: true, ringCls: '', p: Math.max(0, Math.min(100, s.total / nx.ore * 100)), ring: '<b>?</b>', name: 'Unknown upgrade', chips: chip('ore', L.fmt(nx.ore), 'dim') + chip('lock', 'this run', 'dim'), label: 'Unknown upgrade. Mine ' + L.fmt(nx.ore) + ' ore this run to reveal it.' });
        host.appendChild(el); upNext = { ring: el.querySelector('.ring'), ore: nx.ore };
      } else if (installed === UPS.length) {
        const w = document.createElement('div'); w.className = 'foot chips'; w.innerHTML = chip('star', 'all installed') + chip('belt', 'relocate', 'dim');
        w.setAttribute('role', 'group'); w.setAttribute('aria-label', 'Everything is installed. Relocate on the Belt tab to start a stronger run.');
        host.appendChild(w);
      }
      const f = document.createElement('div'); f.className = 'foot chips'; f.innerHTML = chip('ups', installed + '/' + UPS.length, 'dim');
      f.setAttribute('role', 'group'); f.setAttribute('aria-label', installed + ' installed, ' + (UPS.length - installed) + ' left');
      host.appendChild(f);
    }
    if (upNext) { // the arc follows what you have mined this run toward the reveal point
      const p = Math.max(0, Math.min(100, s.total / upNext.ore * 100)).toFixed(1);
      if (upNext.ring.__p !== p) { upNext.ring.__p = p; upNext.ring.style.setProperty('--p', p); }
    }
    vis.forEach((u) => {
      const b = upEls[u.id]; if (!b) return;
      const can = s.ore >= u.cost && !L.upgradeNeedsBelt(s, u); b.disabled = !can; b.classList.toggle('can', can);
    });
  }
  const resetUpgradeList = () => { upKey = ''; };

  /* ---------- cosmetics: skins bought with spare survey points ---------- */
  const skinEls = [];
  const swatch = (k) => {
    if (!k) return '#464c68'; // the default look
    if (k.slot === 'rock') { const c = skinRockColors(k); return 'linear-gradient(135deg, ' + c.rock + ' 50%, ' + c.vein + ' 50%)'; }
    if (k.slot === 'fleet') return 'linear-gradient(135deg, ' + k.paint.hull + ' 50%, ' + k.paint.mid + ' 50%)';
    return 'linear-gradient(135deg, ' + (k.sky.nebula || '#0b1020') + ' 50%, ' + k.sky.star + ' 50%)';
  };
  const SLOT_ICON = { rock: 'tap', fleet: 'fleet', sky: 'stars' };
  function buildSkins() {
    const host = $('skins'); host.textContent = ''; skinEls.length = 0;
    SKIN_SLOTS.forEach((slot) => {
      const g = document.createElement('h3'); g.className = 'grp'; g.innerHTML = icon(SLOT_ICON[slot.id] || 'star', 16) + slot.name; host.appendChild(g);
      const list = document.createElement('div'); list.className = 'achgrid skinlist'; host.appendChild(list);
      const defaults = { id: '', slot: slot.id, name: slot.id === 'rock' ? 'Belt colours' : 'Standard', cost: 0, meta: slot.id === 'rock' ? 'Changes with each belt.' : 'The original look.' };
      [defaults, ...SKINS.filter((k) => k.slot === slot.id)].forEach((k) => {
        const el = document.createElement('article'); el.className = 'at skin';
        el.innerHTML = '<div class="atop"><span class="sw"></span><div class="abody"><h3 class="atitle"></h3><span class="atags chips"></span></div></div><button class="buy" type="button"><span class="bn"></span><span class="bc"></span></button>';
        el.querySelector('.sw').style.background = swatch(k.id ? k : null);
        el.querySelector('.atitle').textContent = k.name;
        const c = { root: el, skin: k, tags: el.querySelector('.atags'), btn: el.querySelector('.buy'), bn: el.querySelector('.bn'), bc: el.querySelector('.bc') };
        c.btn.addEventListener('click', () => { if (!k.id || L.owns_skin(S(), k.id)) h.onWearSkin(slot.id, k.id); else if (k.streak === undefined) h.onBuySkin(k.id); });
        list.appendChild(el); skinEls.push(c);
      });
    });
  }
  function updateSkins(s) {
    const spare = L.spendablePoints(s);
    setHtml($('skin-pts'), chip('star', String(spare), '', 16)); $('skin-pts').setAttribute('aria-label', spare + ' survey points to spend');
    setText($('skin-note'), 'Skins are bought with survey points, 1 for every relocation, or earned with a daily supply streak. They only change how the game looks, and spending points never lowers your bonus. ' + SKIN_SLOTS.map((x) => x.name + ': ' + x.note).join(' '));
    skinEls.forEach((c) => {
      const k = c.skin, worn = k.id ? L.wornSkin(s, k.slot) === k : !L.wornSkin(s, k.slot);
      const owned = !k.id || L.owns_skin(s, k.id);
      const streakSkin = k.streak !== undefined;
      c.root.classList.toggle('worn', worn);
      setHtml(c.tags, owned ? (streakSkin ? chip('flame', k.streak + 'd', 'dim', 12) : '') : streakSkin ? chip('flame', k.streak + 'd', 'dim', 12) : chip('star', String(k.cost), 'dim', 12));
      const said = owned ? (k.meta || (streakSkin ? 'Streak reward: ' + k.streak + ' days' : 'Owned')) : streakSkin ? 'Reach a ' + k.streak + '-day supply streak. Your best: ' + s.stats.best + '.' : 'Costs ' + k.cost + ' survey point' + (k.cost === 1 ? '' : 's');
      c.btn.setAttribute('aria-label', (worn ? 'Worn: ' : owned ? 'Wear ' : streakSkin ? 'Locked: ' : 'Buy ') + k.name + '. ' + said);
      c.root.title = said;
      if (worn) { setHtml(c.bn, icon('check', 16)); setHtml(c.bc, ''); c.btn.disabled = true; c.btn.classList.remove('can'); }
      else if (owned) { setText(c.bn, 'Wear'); setHtml(c.bc, ''); c.btn.disabled = false; c.btn.classList.add('can'); }
      else if (streakSkin) { setHtml(c.bn, icon('lock', 16)); setHtml(c.bc, ''); c.btn.disabled = true; c.btn.classList.remove('can'); }
      else { const can = spare >= k.cost; setText(c.bn, 'Buy'); setHtml(c.bc, icon('star', 14) + k.cost); c.btn.disabled = !can; c.btn.classList.toggle('can', can); }
    });
  }

  /* ---------- belt ---------- */
  let beltView = 'relocate'; // relocate | cosmetics | more
  function setBeltView(v) {
    beltView = v;
    document.querySelectorAll('#beltseg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    document.querySelectorAll('[data-bview]').forEach((el) => { el.hidden = el.dataset.bview !== v; });
  }
  /* ---------- captain's log: journal and logbook ---------- */
  function updateCaptain(s) {
    if (activeTab !== 'captain') return;
    const chapters = L.journalCount(s);
    setHtml($('jcount'), chip('captain', chapters + '/' + JOURNAL.length, '', 16));
    $('jcount').setAttribute('aria-label', chapters + ' of ' + JOURNAL.length + ' chapters unlocked');
    $('jpips').setAttribute('aria-label', chapters + ' of ' + JOURNAL.length + ' chapters unlocked. A story of the Drift, told as you go.');
    $('jpips').querySelectorAll('b').forEach((p, i) => p.classList.toggle('on', i < chapters));
    $('jnew').hidden = chapters <= s.journalSeen;
    setText($('st-all'), L.fmt(s.allTime) + ' t'); setText($('st-run'), L.fmt(s.total) + ' t');
    setText($('st-taps'), s.taps.toLocaleString('en-US'));
    setText($('st-fleet'), String(L.fleetCount(s)));
    setText($('st-runs'), String(s.runs));
    const xp = L.expeditionsUnlocked(s); // stays out of the grid until expeditions open
    $('stt-trips').hidden = $('stt-data').hidden = $('stt-cuts').hidden = !xp;
    setText($('st-trips'), String(s.stats.trips)); setText($('st-data'), String(s.data)); setText($('st-cuts'), String(s.stats.siphonCuts));
    $('stt-duck').hidden = !(s.stats.ducks > 0); // stays secret until the first duck
    setText($('st-duck'), String(s.stats.ducks || 0));
    setText($('st-comets'), String(s.stats.comets)); setText($('st-missions'), String(s.stats.missions));
    setText($('st-played'), L.fmtShort(s.stats.played)); setText($('st-peak'), L.fmt(s.stats.peak) + ' t/s'); setText($('st-run-best'), String(s.stats.bestRun));
    setText($('st-best'), s.stats.best + (s.stats.best === 1 ? ' day' : ' days')); setText($('st-ach'), L.secretsDone(s) ? L.achCount(s) + ' of ' + ACHS.length : String(L.achCount(s))); // the total stays a secret until every secret one is found
    setText($('st-rank'), L.rankFor(L.achCount(s)).name);
  }

  function updateBelt(s) {
    if (activeTab !== 'belt') return;
    $('bs-relocate').hidden = L.prestigeGain(s) < 1;           // a relocation is ready
    const pv = L.relocatePreview(s), g = pv.gain, belt = beltFor(s.runs), next = beltFor(s.runs + 1);
    setHtml($('rl-belt-chip'), chip('belt', belt.name, 'dim', 16)); $('rl-belt-chip').setAttribute('aria-label', 'Current belt: ' + belt.name);
    setHtml($('rl-pts-chip'), chip('star', String(s.points), 'dim', 16)); $('rl-pts-chip').setAttribute('aria-label', s.points + ' survey points');
    updateSkins(s);
    const btn = $('relocate'); btn.disabled = g < 1;

    // What relocating gives (and costs), as chips and before-to-after rows.
    const gainSaid = g >= 1 ? '+1 survey point, and everything you earn ×' + pv.ratio.toFixed(2) : 'Not yet: ' + L.fmt(Math.max(0, pv.nextAt - s.total)) + ' t to go';
    setHtml($('rl-gain'), g >= 1 ? chip('star', '+1', 'hot', 16) + chip('bolt', '×' + pv.ratio.toFixed(2), 'hot', 16) : chip('lock', '', 'dim', 16) + chip('ore', L.fmt(Math.max(0, pv.nextAt - s.total)) + ' to go', '', 16));
    $('rl-gain').setAttribute('aria-label', gainSaid);
    setFill($('rl-fill'), pv.progress * 100);
    setHtml($('rl-sofar'), chip('ore', L.fmt(s.total), 'dim')); setHtml($('rl-target'), chip('flag', L.fmt(pv.nextAt), 'dim'));
    $('rl-nums').setAttribute('aria-label', (g >= 1 ? 'More bonus' : 'Your first bonus') + ' comes at ' + L.fmt(pv.nextAt) + ' t this run (' + L.fmt(s.total) + ' so far). The bar shows the way there.');
    $('rl-detail').hidden = g < 1;
    const arrow = (a, b) => a + ' → ' + b;
    setHtml($('rl-pts'), chip('star', arrow(pv.pointsBefore, pv.pointsAfter), '', 14));
    setHtml($('rl-sb'), chip('bolt', arrow('+' + pct(pv.surveyBefore), '+' + pct(pv.surveyAfter)), '', 14));
    setHtml($('rl-total'), chip('ore', arrow('+' + L.fmtPct(pv.bonusBefore, 0), '+' + L.fmtPct(pv.bonusAfter, 0)), '', 14));
    setHtml($('rl-belt'), chip('belt', arrow(belt.name, next.name), '', 14));
    const lose = pv.lose;
    setHtml($('rl-lose'), chip('ore', L.fmt(lose.ore), 'dim') + chip('fleet', lose.vessels + (lose.vessels === 1 ? ' vessel' : ' vessels'), 'dim') + chip('ups', lose.upgrades + (lose.upgrades === 1 ? ' upgrade' : ' upgrades'), 'dim') + chip('clock', 'run ' + L.fmt(lose.run), 'dim'));
    $('rl-lose').setAttribute('aria-label', 'You lose: ' + L.fmt(lose.ore) + ' t of ore, ' + lose.vessels + ' vessel' + (lose.vessels === 1 ? '' : 's') + ', ' + lose.upgrades + ' upgrade' + (lose.upgrades === 1 ? '' : 's') + ' and this run\'s ' + L.fmt(lose.run) + ' t of progress.');
    const idle = '<span class="bn">Relocate</span><span class="bc">' + (g >= 1 ? icon('star', 14) + '+1' : icon('lock', 14)) + '</span>';
    btn.__idle = idle; if (!btn.__armed) setHtml(btn, idle); // while "tap again" is showing, leave it alone
    if (!btn.__armed) btn.setAttribute('aria-label', g >= 1 ? 'Relocate to ' + next.name + ': ' + gainSaid : 'Relocate: ' + gainSaid);
    const sw = (el, on) => { el.setAttribute('aria-checked', String(!!on)); el.classList.toggle('on', !!on); };
    sw($('snd'), s.sound); sw($('mus'), s.music); sw($('hap'), s.haptics);
    if (!$('notify-row').hidden) sw($('notify'), s.notify);
  }

  /** "2d 5h", "5h 12m" or "9m" for a span in milliseconds. */
  function leftText(ms) {
    const m = Math.max(1, Math.round(ms / 60000)), d = Math.floor(m / 1440), hr = Math.floor((m % 1440) / 60);
    return d ? d + 'd ' + hr + 'h' : hr ? hr + 'h ' + (m % 60) + 'm' : m + 'm';
  }

  /* ---------- goals ---------- */
  const G = { dots: [], m: [], w: [], cache: [] }, achEls = [];
  let achKey = '', achView = 'type'; // view: next (closest to done), type (grouped), done (earned)
  let goalsFocus = null; // { chain } or { any: true }: scroll to a commendation reward the next time the Goals tab draws
  const freshAch = new Set(); // earned this session; shown with a NEW pill until the Goals tab is left
  function buildGoals() {
    const dots = $('dots'); dots.textContent = ''; G.dots = [];
    for (let i = 1; i <= 7; i++) {
      const d = document.createElement('span'); d.className = 'dot'; d.textContent = String(i);
      if (i === 7) d.insertAdjacentHTML('beforeend', '<i title="Day 7 adds a bonus boost">' + icon('bolt', 12) + '</i>'); // the seventh day carries the bonus boost
      dots.appendChild(d); G.dots.push(d);
    }
    const missionRow = (onSwap, onClaim, afterClaim) => {
      const el = document.createElement('article'); el.className = 'mrow';
      el.innerHTML = '<div class="micon" aria-hidden="true"></div><div class="mbody"><div class="mtitle"></div><div class="mbar" aria-hidden="true"><i></i></div><div class="mnums"><span class="np"></span><span class="rw"></span></div></div><div class="mact"><button class="qb swap" type="button"></button><button class="buy" type="button"><span class="bn">Claim</span><span class="bc"></span></button></div>';
      const c = { el, mic: el.querySelector('.micon'), text: el.querySelector('.mtitle'), fill: el.querySelector('.mbar i'), np: el.querySelector('.np'), rw: el.querySelector('.rw'), swap: el.querySelector('.swap'), btn: el.querySelector('.buy'), bc: el.querySelector('.bc') };
      c.swap.innerHTML = icon('swap', 18) + '<span class="adbadge" hidden>' + icon('play', 10) + '</span>'; c.badge = c.swap.querySelector('.adbadge');
      c.swap.addEventListener('click', onSwap);
      c.btn.addEventListener('click', () => { onClaim(); afterClaim(el); });
      return c;
    };
    const host = $('missions'); host.textContent = ''; G.m = [];
    for (let i = 0; i < 3; i++) {
      const c = missionRow(() => h.onSwapMission(i), () => h.onClaimMission(i), (el) => { if (el.hidden) $('cache-btn').focus(); }); // the claimed row is gone; keep keyboard focus on the page
      host.appendChild(c.el); G.m.push(c);
    }
    const wh = $('weeklies'); wh.textContent = ''; G.w = [];
    for (let i = 0; i < 3; i++) {
      const c = missionRow(() => h.onSwapWeekly(i), () => h.onClaimWeekly(i), (el) => { if (el.hidden) { const sect = $('weekly-sect'); sect.tabIndex = -1; sect.focus({ preventScroll: true }); } });
      wh.appendChild(c.el); G.w.push(c);
    }
    const cd = $('cache-dots'); cd.textContent = ''; G.cache = [];
    for (let i = 0; i < 3; i++) { const d = document.createElement('b'); cd.appendChild(d); G.cache.push(d); }
    $('cache-ico').innerHTML = icon('crate', 20);
    $('supply-btn').addEventListener('click', () => h.onClaimSupply());
    $('ev-help-btn').innerHTML = icon('help', 16);
    document.querySelectorAll('.si[data-i]').forEach((e) => { e.innerHTML = icon(e.dataset.i, 20); });
    const jp = $('jpips'); jp.textContent = ''; JOURNAL.forEach(() => jp.appendChild(document.createElement('b')));
    $('journal-open').insertAdjacentHTML('afterbegin', icon('captain', 20));
    $('ach-help-btn').innerHTML = icon('help', 16);
    $('ach-help-btn').addEventListener('click', () => { const open = $('achnote').hidden; $('achnote').hidden = !open; $('ach-help-btn').setAttribute('aria-expanded', String(open)); });
    const seg = (v, ic, word) => { $('achseg').querySelector('[data-v="' + v + '"]').innerHTML = icon(ic, 20) + word; };
    seg('type', 'grid', 'Type'); seg('next', 'next', 'Next'); seg('done', 'check', 'Earned');
    $('ev-help-btn').addEventListener('click', () => { const open = $('ev-desc').hidden; $('ev-desc').hidden = !open; $('ev-help-btn').setAttribute('aria-expanded', String(open)); });
    $('ach-claim').addEventListener('click', () => h.onClaimAch(null));
    $('cache-btn').addEventListener('click', () => h.onClaimChest());
  }
  function setBtn(c, can, bn, bc) {
    setText(c.bn, bn); setText(c.bc, bc || ''); c.btn.disabled = !can; c.btn.classList.toggle('can', can);
  }
  function setFill(el, p) {
    const w = Math.max(0, Math.min(100, p)) + '%';
    if (el.style.width !== w) el.style.width = w;
  }
  /* ---------- commendations: one tile per chain (Bronze, Silver, Gold...) ---------- */
  const tierOf = (a) => Math.min(4, a.tier);
  const pct = (x) => L.fmtPct(x);
  const ratio = (s, a) => Math.min(1, L.achValue(s, a) / a.t);
  const chainOrder = (x, y) => ACH_GROUPS.indexOf(x.group) - ACH_GROUPS.indexOf(y.group) || L.CHAINS.indexOf(x) - L.CHAINS.indexOf(y);

  /** Which chains the current view lists, in order. */
  function achList(s) {
    const shown = L.CHAINS.filter((c) => !L.chainHidden(s, c));
    if (achView === 'done') return shown.filter((c) => L.chainState(s, c).earnedCount > 0).sort(chainOrder);
    if (achView === 'type') return shown.sort(chainOrder); // secret ones stay out of sight until they are earned
    return shown.filter((c) => !L.chainState(s, c).complete)
      .sort((x, y) => ratio(s, L.chainState(s, y).next) - ratio(s, L.chainState(s, x).next)).slice(0, 10);
  }

  function buildAch(s) {
    const host = $('achs'); host.textContent = ''; achEls.length = 0;
    const list = achList(s), grouped = achView !== 'next';
    let lastGroup = '';
    if (!list.length) {
      const e = document.createElement('div'); e.className = 'empty';
      e.textContent = achView === 'done' ? 'Nothing earned yet. Keep mining!' : 'Every visible commendation is complete.';
      host.appendChild(e);
    }
    list.forEach((chain) => {
      if (grouped && chain.group !== lastGroup) {
        lastGroup = chain.group;
        const g = document.createElement('h3'); g.className = 'grp'; g.textContent = chain.group; host.appendChild(g);
      }
      const el = document.createElement('article'); el.className = 'at';
      el.innerHTML = '<button class="atop" type="button" aria-expanded="false"><span class="med" aria-hidden="true"></span><span class="abody"><h3 class="atitle"></h3><span class="atags"></span></span><span class="ahelp" aria-hidden="true">' + icon('help', 16) + '</span></button><p class="agoal" hidden></p><div class="mbar" aria-hidden="true"><i></i></div><div class="mnums"><span class="tiernum"></span><span class="pips" aria-hidden="true"></span></div><button class="cchip" type="button" hidden></button><span class="sr"></span>';
      el.querySelector('.atitle').textContent = chain.title;
      const top = el.querySelector('.atop'), goal = el.querySelector('.agoal');
      top.addEventListener('click', () => { const open = goal.hidden; goal.hidden = !open; top.setAttribute('aria-expanded', String(open)); }); // tap the title to read what it asks for
      const btn = el.querySelector('.cchip');
      btn.addEventListener('click', () => {
        h.onClaimAch(chain.id);
        if (btn.hidden) $('achseg').querySelector('[aria-pressed="true"]').focus(); // the button is gone; keep focus in the section
      });
      const pips = chain.steps.map((step) => {
        const p = document.createElement('span'); p.className = 'pip t' + tierOf(step);
        el.querySelector('.pips').appendChild(p); return p;
      });
      host.appendChild(el);
      achEls.push({ chain, root: el, pips, med: el.querySelector('.med'), tags: el.querySelector('.atags'), tier: el.querySelector('.tiernum'), track: el.querySelector('.mbar'), fill: el.querySelector('.mbar i'), sr: el.querySelector('.sr'), goal, btn });
    });
    achKey = achView + '|' + L.achCount(s);
  }

  function updateAch(s) {
    const n = L.achCount(s), rank = L.rankFor(n), nextRank = RANKS.find((r) => r.min > n);
    if (achKey !== achView + '|' + n) buildAch(s);
    const total = L.secretsDone(s) ? n + '/' + ACHS.length : String(n); // no total until every secret commendation is earned
    setHtml($('achcount'), chip('goals', total, '', 16)); $('achcount').setAttribute('aria-label', n + (L.secretsDone(s) ? ' of ' + ACHS.length : '') + ' commendations earned');
    setHtml($('achrank'), chip('star', rank.name, 'dim', 16));
    $('achrank').setAttribute('aria-label', 'Rank: ' + rank.name + (nextRank ? '. Next: ' + nextRank.name + ' at ' + nextRank.min + ' (' + (nextRank.min - n) + ' to go).' : '. The highest rank.'));
    setHtml($('achbonus'), chip('bolt', '+' + pct(L.achBonusTotal(s)), 'dim', 16)); $('achbonus').setAttribute('aria-label', 'Commendation bonus to output and taps: +' + pct(L.achBonusTotal(s)));
    setText($('achnote'), 'Each tier you reach gives a permanent output and tap bonus (+1% for the first 32, +0.5% for the rest) and a one-time ore gift you claim here. They stay through relocations. Current bonus: +' + pct(L.achBonusTotal(s)) + '.' + (nextRank ? ' Next rank: ' + nextRank.name + ' at ' + nextRank.min + ' (' + (nextRank.min - n) + ' to go).' : ' You hold the highest rank.'));
    const all = L.pendingGifts(s), ab = $('ach-claim');
    ab.hidden = all.count < 2; // one waiting gift is claimed from its own card
    if (all.count >= 2) { setHtml(ab, '<span class="bn">Claim all</span><span class="bc">' + icon('ore', 14) + '+' + L.fmt(all.ore) + '</span>'); ab.setAttribute('aria-label', 'Claim all ' + all.count + ' rewards, ' + L.fmt(all.ore) + ' ore'); }
    achEls.forEach((e) => {
      const st = L.chainState(s, e.chain), a = st.next || st.last, tier = tierOf(a), cls = st.complete ? 'tc' : 't' + tier;
      e.root.classList.toggle('done', st.complete);
      e.pips.forEach((p, i) => p.classList.toggle('on', i < st.earnedCount));
      if (e.med.dataset.k !== cls) { e.med.dataset.k = cls; e.med.className = 'med ' + cls; }
      setHtml(e.med, icon(st.complete ? 'check' : 'star', 18));
      const fresh = e.chain.steps.some((x) => freshAch.has(x.id));
      setHtml(e.tags, (e.chain.secret ? chip('lock', 'secret', 'dim', 12) : '') + (fresh ? chip('', 'New', 'hot') : ''));
      e.track.hidden = st.complete;
      const gift = L.pendingGifts(s, e.chain.id);
      e.btn.hidden = !gift.count; e.root.classList.toggle('claim', gift.count > 0);
      if (gift.count) { setHtml(e.btn, icon('ore', 14) + '+' + L.fmt(gift.ore)); e.btn.setAttribute('aria-label', 'Claim ' + L.fmt(gift.ore) + ' ore for ' + e.chain.title); }
      const earnedNames = e.chain.steps.filter((x) => s.ach[x.id]).map((x) => x.name);
      let said;
      if (st.complete) { setText(e.tier, 'Complete'); said = e.chain.title + ': every tier earned (' + earnedNames.join(', ') + ').'; }
      else {
        const v = Math.min(L.achValue(s, a), a.t);
        setText(e.tier, TIER_NAMES[tier - 1] + ' · ' + L.fmt(v) + '/' + L.fmt(a.t)); setFill(e.fill, 100 * v / a.t);
        said = e.chain.title + ', ' + TIER_NAMES[tier - 1] + ': ' + a.name + '. ' + a.desc + ' ' + L.fmt(v) + ' of ' + L.fmt(a.t) + '. Tier ' + (st.earnedCount + 1) + ' of ' + st.total + '. Reward: +' + pct(L.achBonus(a)) + ' output and about ' + L.fmt(L.achGiftAmount(s, a)) + ' ore.' + (earnedNames.length ? ' Earned: ' + earnedNames.join(', ') + '.' : '');
      }
      setText(e.sr, said); e.root.title = a.name + ': ' + (st.complete ? 'every tier earned' : a.desc);
      setText(e.goal, st.complete ? a.name + ': every tier earned.' : a.name + ': ' + a.desc + ' Reward: +' + pct(L.achBonus(a)) + ' output and about ' + L.fmt(L.achGiftAmount(s, a)) + ' t.'); // shown when the title is tapped
    });
  }
  /** Marks commendations earned just now, so they carry a NEW pill (and the Goals tab a dot) until the player has seen them. */
  function markNew(ids) { ids.forEach((id) => freshAch.add(id)); achKey = ''; }
  /** The Swap button of a mission card: hidden once the mission is done, and says what the swap costs. */
  function setSwap(c, done, free, s) {
    const adOk = h.rewardsOpen(), label = free ? (L.adsRemoved(s) ? 'Swap this mission' : 'Swap this mission, free') : adOk ? 'Swap this mission, watch an ad' : 'Swap this mission, no ad ready';
    c.swap.hidden = done;
    c.swap.setAttribute('aria-label', label); c.swap.title = label;
    c.badge.hidden = free; // a small play mark: swapping costs watching an ad
    c.swap.disabled = !free && !adOk;
  }
  /** Fills one mission row (daily or weekly): its icon, goal, progress bar and numbers, reward chip, and the Swap or Claim button. */
  function paintMission(c, m, rew, free, s) {
    const done = m.progress >= m.target;
    c.el.hidden = m.claimed; // claimed missions leave the list
    setText(c.text, L.missionText(m)); setFill(c.fill, 100 * m.progress / m.target);
    setText(c.np, L.fmt(m.progress) + ' / ' + L.fmt(m.target));
    setHtml(c.rw, chip('ore', '+' + L.fmt(rew), 'dim')); c.rw.hidden = done; // a finished mission shows its reward on the Claim button instead
    c.mic.classList.toggle('done', done); setHtml(c.mic, icon(done ? 'check' : (MISSION_ICON[m.type] || 'tap'), 20));
    setSwap(c, done, free, s);
    c.btn.hidden = !done; c.btn.disabled = !done; c.btn.classList.toggle('can', done);
    setHtml(c.bc, icon('ore', 14) + L.fmt(rew));
    c.btn.setAttribute('aria-label', 'Claim ' + L.fmt(rew) + ' ore for: ' + L.missionText(m));
  }
  function updateGoals(s, date) {
    const D = s.daily; if (!D) return;
    const can = L.canSupply(s, date), cyc = L.supplyCycle(s, date), f = L.supplyFactor(L.nextStreak(s, date));
    G.dots.forEach((d, i) => { d.classList.toggle('on', i < cyc.filled); d.classList.toggle('next', can && i === cyc.nextDay - 1); });
    $('dots').setAttribute('aria-label', 'Supply streak, week ' + cyc.week + ': ' + cyc.filled + ' of 7 days');
    setHtml($('supweek'), chip('', 'Week ' + cyc.week, 'dim'));
    const run = L.shownStreak(s, date), fl = $('supflame'), tier = L.streakTier(run);
    fl.hidden = run < 1;
    if (run >= 1) {
      if (fl.dataset.n !== String(run)) { fl.dataset.n = String(run); fl.innerHTML = icon('flame', 18) + '<span>' + run + '</span>'; }
      fl.dataset.tier = String(tier); fl.title = run + '-day streak'; fl.setAttribute('aria-label', run + '-day streak');
    }
    const nk = L.nextStreakSkin(s), reward = L.supplyReward(s, date);
    const label = (can
      ? 'Day ' + cyc.nextDay + ' pays ×' + f + (cyc.week > 1 ? ' (the top rate)' : '') + ', about ' + L.fmt(reward) + ' t' + (cyc.nextDay === 7 ? ', plus a ' + L.SUPPLY_WEEK_BOOST_SECONDS + ' second ×' + FRENZY_MULT + ' boost' : '') + '. Miss a day and the streak starts over.'
      : 'Collected for today. Streak: ' + s.streak + (s.streak === 1 ? ' day. ' : ' days. ') + (cyc.filled === 7 ? 'Week ' + cyc.week + ' complete! A new week starts tomorrow.' : cyc.week > 1 || s.streak >= 6 ? 'Day 7 of each week adds a ' + L.SUPPLY_WEEK_BOOST_SECONDS + ' second ×' + FRENZY_MULT + ' boost.' : 'Come back tomorrow for a bigger drop.'))
      + ' ' + (nk ? 'Next streak skin: ' + nk.name + ' at ' + nk.streak + ' days. Your best: ' + s.stats.best + '.' : 'Every streak skin is unlocked.');
    setHtml($('sup-chips'), (can ? chip('ore', '×' + f) + (cyc.nextDay === 7 ? chip('bolt', '×' + FRENZY_MULT + ' · ' + L.SUPPLY_WEEK_BOOST_SECONDS + 's') : '') : (cyc.filled === 7 ? chip('check', 'Week ' + cyc.week + ' done') : chip('check', 'Collected', 'dim')))
      + (nk ? chip('flame', nk.streak + 'd · ' + nk.name, 'dim') : chip('star', 'all skins', 'dim')));
    $('sup-chips').setAttribute('aria-label', label);
    const ev = L.activeEvent(date), nx_ = ev ? null : L.nextEvent(date), es = $('event-sect'), shown = ev || nx_;
    es.classList.toggle('on', !!ev);
    es.hidden = !shown;
    if (shown) {
      setHtml($('ev-name'), chip('star', (ev ? '' : 'Next: ') + shown.name, ev ? 'hot' : 'dim', 16));
      setHtml($('ev-time'), chip('clock', (ev ? '' : 'in ') + leftText((ev ? ev.endsAt - date.getTime() : nx_.startsAt - date.getTime())), 'dim'));
      setHtml($('ev-fx'), L.eventEffects(shown).map((x) => chip(x.icon, x.label)).join(''));
      $('ev-fx').setAttribute('aria-label', shown.name + ' ' + (ev ? 'ends in ' + leftText(ev.endsAt - date.getTime()) : 'starts in ' + leftText(nx_.startsAt - date.getTime())) + '. ' + shown.desc);
      setText($('ev-desc'), shown.desc);
    }
    const sb = $('supply-btn'); sb.disabled = !can;
    setHtml(sb, can ? '<span class="bn">Claim</span><span class="bc">' + icon('ore', 14) + L.fmt(reward) + '</span>' : '<span class="bn">' + icon('check', 18) + '</span>');
    sb.setAttribute('aria-label', can ? 'Claim the supply drop, ' + L.fmt(reward) + ' ore' : 'Collected for today');

    const mid = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const left = Math.max(0, Math.floor((mid - date) / 60000));
    setHtml($('reset'), chip('clock', Math.floor(left / 60) + 'h ' + (left % 60) + 'm', 'dim'));
    const rew = L.missionReward(s);
    D.missions.forEach((m, i) => paintMission(G.m[i], m, rew, L.swapIsFree(s), s));
    const W = s.weekly;
    if (W) {
      const wrew = L.weeklyReward(s), wLeft = Math.max(0, L.weekEndsAt(date) - date.getTime());
      setHtml($('wreset'), chip('clock', leftText(wLeft), 'dim'));
      W.missions.forEach((m, i) => paintMission(G.w[i], m, wrew, L.swapIsFreeWeekly(s), s));
      const wAll = W.missions.every((m) => m.claimed), wd = $('wdone');
      wd.hidden = !wAll;
      if (wAll) { setHtml(wd, chip('check', 'All done') + chip('clock', 'new on Monday', 'dim')); wd.setAttribute('aria-label', 'All done for this week. New missions arrive on Monday.'); }
    }
    $('weekly-sect').hidden = !W;
    const got = D.missions.filter((m) => m.claimed).length, all = got === 3, cr = L.chestReward(s);
    const md = $('mdone'); md.hidden = !all;
    if (all) { setHtml(md, chip('check', 'All done') + (D.chest ? chip('clock', 'new at midnight', 'dim') : chip('crate', 'open your cache', 'dim'))); md.setAttribute('aria-label', D.chest ? 'All done for today. New missions arrive at midnight.' : 'All three missions done. Open your cache below.'); }
    G.cache.forEach((d, i) => d.classList.toggle('on', i < got));
    $('cache-dots').hidden = D.chest; // once opened, the pips give way to the countdown
    $('cache-time').hidden = !D.chest;
    if (D.chest) setHtml($('cache-time'), chip('clock', Math.floor(left / 60) + 'h ' + (left % 60) + 'm', 'dim'));
    $('cache-dots').setAttribute('aria-label', got + ' of 3 missions claimed');
    const cb = $('cache-btn'); cb.disabled = D.chest || !all; cb.classList.toggle('can', !cb.disabled);
    setHtml($('cache-btn').querySelector('.bn'), D.chest ? icon('check', 18) : 'Open');
    setHtml($('cache-btn').querySelector('.bc'), D.chest ? '' : icon('ore', 14) + L.fmt(cr));
    cb.setAttribute('aria-label', D.chest ? 'Daily cache opened for today. The next one arrives at midnight.' : 'Open the daily cache, ' + L.fmt(cr) + ' ore and ×' + FRENZY_MULT + ' output for 60 seconds' + (all ? '' : '. Claim all three missions to unlock it'));

    updateAch(s);
    if (goalsFocus) { const f = goalsFocus; goalsFocus = null; spotlightReward(s, f); }
  }
  /**
   * Scrolls to a commendation reward and flashes it. A commendation that was asked for (f.chain, from its banner) is shown first.
   * Otherwise, when several rewards are waiting, the "Claim all" button is the place to start; with just one, its card.
   */
  function spotlightReward(s, f) {
    const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (!f.chain && L.pendingGifts(s).count >= 2) {
      const all = $('ach-claim');
      if (!all.hidden) {
        all.scrollIntoView({ block: 'center', behavior: smooth });
        all.classList.add('spot');
        setTimeout(() => all.classList.remove('spot'), 1800);
        return;
      }
    }
    const find = () => (f.chain ? achEls.find((e) => e.chain.id === f.chain) : achEls.find((e) => !e.btn.hidden));
    let e = find();
    if (!e && (f.chain || L.pendingGifts(s).count > 0)) { // the current view leaves it out: show every chain
      achView = 'type'; achKey = '';
      document.querySelectorAll('#achseg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === 'type')));
      updateAch(s);
      e = find();
    }
    if (!e) return; // nothing waiting: stay at the top, where the daily rewards are
    e.root.scrollIntoView({ block: 'center', behavior: smooth });
    e.root.classList.add('spot');
    setTimeout(() => e.root.classList.remove('spot'), 1800);
  }
  const resetAchList = () => { achKey = ''; freshAch.clear(); };

  /* ---------- cargo pod (rewarded ad) ---------- */
  function updatePod(s, date) {
    const info = h.podInfo(date.getTime()), sect = $('pod-sect');
    sect.hidden = !info;
    if (!info) return;
    const ready = info.waitMs <= 0;
    setText($('pod-note'), ready
      ? (info.free ? 'Free bonus, thanks to removing ads.' : 'Watch a short ad. Optional.')
      : 'Next cargo pod in ' + L.fmtDur(Math.ceil(info.waitMs / 1000)) + '.');
    setBtn({ btn: $('pod-btn'), bn: $('pod-bn'), bc: $('pod-bc') }, ready, ready ? (info.free ? 'Collect' : 'Watch ad') : 'Wait', ready ? '+' + L.fmt(info.reward) : '');
  }

  /* ---------- shop ---------- */
  const shopEls = {};
  function buildShop() {
    const host = $('shop'); host.textContent = '';
    PRODUCTS.forEach((p) => {
      const el = document.createElement('article'); el.className = 'card up';
      el.innerHTML = '<div class="info"><h3 class="name"></h3><p class="desc"></p><p class="meta"></p></div><button class="buy" type="button"><span class="bn"></span><span class="bc"></span></button>';
      el.querySelector('.name').textContent = p.name; el.querySelector('.desc').textContent = p.desc;
      const c = { meta: el.querySelector('.meta'), btn: el.querySelector('.buy'), bn: el.querySelector('.bn'), bc: el.querySelector('.bc') };
      c.btn.addEventListener('click', () => h.onBuyProduct(p));
      host.appendChild(el); shopEls[p.id] = c;
    });
    $('restore').addEventListener('click', () => h.onRestore());
  }
  function updateShop(s) {
    $('shop-note').hidden = PRODUCTS.some((p) => h.priceOf(p.id));
    PRODUCTS.forEach((p) => {
      const c = shopEls[p.id], owned = L.owns(s, p.id), price = h.priceOf(p.id);
      setText(c.meta, owned ? 'Owned' : p.hours ? 'Pays about ' + L.fmt(L.productOre(s, p)) + ' t at your current output' : '');
      if (owned) setBtn(c, false, 'Owned', '');
      else if (!price) setBtn(c, false, 'Unavailable', '');
      else setBtn(c, !h.isBusy(), 'Buy', price);
    });
  }
  function setShopVisible(on) {
    $('nav-shop').hidden = !on;
    if (!on && activeTab === 'shop') selectTab('fleet');
  }

  /* ---------- offer banner (e.g. double offline earnings) ---------- */
  let offerGo = null;
  function showOffer(text, button, onGo) {
    offerGo = onGo;
    setText($('offer-text'), text); setText($('offer-go'), button);
    $('offer').hidden = false;
  }
  const hideOffer = () => { $('offer').hidden = true; offerGo = null; };

  /* ---------- HUD and whole-screen refresh ---------- */
  let lastOre = '';
  function updateOre(s) {
    const t = L.fmtOre(s.ore);
    if (t !== lastOre) { lastOre = t; $('ore').textContent = t; }
  }
  function update(now, date) {
    const s = S();
    const o = L.ops(s, now);
    setText($('rate'), '+' + L.fmt(o) + ' t/s'); setText($('tapv'), 'tap +' + L.fmt(L.tapValue(s, now, o)));
    const evNow = L.activeEvent(date), ep = $('evpill');
    ep.hidden = !evNow; if (evNow) { setText(ep, evNow.name); ep.title = evNow.desc; }
    const b = $('bonus'), bx = L.surveyMult(s) * L.achMult(s) * L.iapMult(s) - 1;
    if (bx >= 0.005) { b.hidden = false; setText(b, '+' + L.fmtPct(bx, 0) + ' bonus'); } else b.hidden = true;
    const sg = (s.rival.share / RIVAL.max * 0.85).toFixed(2); // the stage's red edge glow follows SIPHON's share
    if ($('siphon-glow').__v !== sg) { $('siphon-glow').__v = sg; $('siphon-glow').style.setProperty('--siphon', sg); }
    const rl2 = 1 - L.rivalMult(s), rpill = $('rivalpill'); // SIPHON's cut, shown only while it takes something
    if (rl2 >= 0.0005) { rpill.hidden = false; setText(rpill, 'SIPHON -' + L.fmtPct(rl2, 1)); } else rpill.hidden = true;
    const rl = h.retroLeft ? h.retroLeft() : 0, rp = $('retropill'); // 8-bit mode countdown
    if (rl > 0) { rp.hidden = false; setText(rp, '8-BIT ' + Math.ceil(rl / 1000) + ' s'); } else rp.hidden = true;
    const fz = $('frenzy');
    if (L.frenzyOn(s, now)) { fz.hidden = false; setText(fz, '×' + FRENZY_MULT + ' for ' + Math.ceil(L.frenzyLeft(s, now)) + 's'); } else fz.hidden = true;
    updateOre(s);
    updateFleet(s); updatePod(s, date); updateXp(s, now); updateRival(s); updateUps(s);
    if (activeTab === 'goals') updateGoals(s, date);
    if (activeTab === 'shop') updateShop(s);
    updateBelt(s); updateCaptain(s);
    $('b-ups').hidden = !L.visibleUps(s).some((u) => s.ore >= u.cost);
    $('b-goals').hidden = !(L.goalsReady(s, date) || (freshAch.size > 0 && activeTab !== 'goals'));
    $('b-belt').hidden = !(L.prestigeGain(s) >= 1);
    $('b-captain').hidden = !(L.journalCount(s) > s.journalSeen);
  }

  /* ---------- tabs and controls ---------- */
  const TABS = ['fleet', 'ups', 'goals', 'shop', 'belt', 'captain'];
  function selectTab(name) {
    if (activeTab === 'goals' && name !== 'goals') { freshAch.clear(); achKey = ''; } // seen now
    if (name === 'goals') achKey = ''; // rebuild so "Next up" is current
    if (name === 'goals' && activeTab !== 'goals') goalsFocus = goalsFocus || { any: true }; // coming from another tab: look for waiting rewards
    const switching = name !== activeTab;
    activeTab = name;
    document.querySelectorAll('.nav button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    TABS.forEach((t) => { $('tab-' + t).hidden = t !== name; });
    if (switching && name !== 'fleet') $('tab-' + name).scrollTop = 0; // Fleet keeps its place; the others start at the top (Goals then jumps to a waiting reward)
  }
  /** A button that needs two taps: the first shows `armedHtml` for 4 seconds, the second runs `action`. `idle()` gives the markup to go back to. */
  function confirmable(btn, idle, armedHtml, action, armedLabel) {
    let armed = false, timer = 0, prevLabel = null;
    const show = (html) => { btn.__h = html; btn.innerHTML = html; };
    const back = () => {
      armed = false; btn.__armed = false; show(idle());
      if (prevLabel === null) btn.removeAttribute('aria-label'); else btn.setAttribute('aria-label', prevLabel); // screen readers hear the normal name again
    };
    btn.addEventListener('click', () => {
      if (!armed) {
        armed = true; btn.__armed = true; show(armedHtml);
        prevLabel = btn.getAttribute('aria-label'); btn.setAttribute('aria-label', armedLabel); // and hear "tap again" while it is armed
        timer = setTimeout(back, 4000); return;
      }
      clearTimeout(timer); back(); action();
    });
  }

  function init() {
    buildFleet(); buildGoals(); buildShop(); buildSkins();
    document.querySelectorAll('#seg button').forEach((b) => b.addEventListener('click', () => {
      buyMode = b.dataset.m === 'max' ? 'max' : +b.dataset.m;
      document.querySelectorAll('#seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      h.onRefresh();
    }));
    document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => { selectTab(b.dataset.tab); h.onRefresh(); }));
    const wipeIdle = icon('trash', 18) + 'Wipe save'; setHtml($('wipe'), wipeIdle);
    confirmable($('relocate'), () => $('relocate').__idle || '<span class="bn">Relocate</span>', '<span class="bn">Tap again</span><span class="bc">' + icon('check', 14) + 'to relocate</span>', h.onRelocate, 'Tap again to relocate. This leaves the belt and loses this run.');
    confirmable($('wipe'), () => wipeIdle, icon('trash', 18) + 'Tap again to wipe', h.onWipe, 'Tap again to wipe your save. This cannot be undone.');
    setHtml($('privacy'), icon('doc', 18) + 'Privacy policy'); setHtml($('save-note'), chip('lock', 'saved on this device', 'dim'));
    document.querySelectorAll('.sico[data-i]').forEach((e) => { e.innerHTML = icon(e.dataset.i, 22); });
    const BELT_ICON = { relocate: 'belt', cosmetics: 'palette', settings: 'gear' };
    document.querySelectorAll('#beltseg button').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(BELT_ICON[b.dataset.v], 22)));
    $('rl-help-btn').innerHTML = icon('help', 16); $('skin-help-btn').innerHTML = icon('help', 16);
    $('rl-help-btn').addEventListener('click', () => { const open = $('rl-help').hidden; $('rl-help').hidden = !open; $('rl-help-btn').setAttribute('aria-expanded', String(open)); });
    $('skin-help-btn').addEventListener('click', () => { const open = $('skin-note').hidden; $('skin-note').hidden = !open; $('skin-help-btn').setAttribute('aria-expanded', String(open)); });
    document.querySelectorAll('#achseg button').forEach((b) => b.addEventListener('click', () => {
      achView = b.dataset.v; achKey = '';
      document.querySelectorAll('#achseg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      h.onRefresh();
    }));
    $('snd').addEventListener('click', h.onToggleSound);
    $('mus').addEventListener('click', h.onToggleMusic);
    $('hap').addEventListener('click', h.onToggleHaptics);
    $('wel-ok').addEventListener('click', closeWelcome);
    $('toast').addEventListener('click', nextToast);
    $('achpop').addEventListener('click', () => {
      const item = achShown;
      hideAchPop();
      closeJournal();
      goalsFocus = item && item.chain ? { chain: item.chain } : { any: true };
      if (activeTab !== 'goals') selectTab('goals');
      h.onRefresh();
    });
    buildXp();
    $('journal-open').addEventListener('click', openJournal);
    $('privacy').addEventListener('click', openPolicy);
    $('policy-close').addEventListener('click', closePolicy);
    document.querySelectorAll('.nav button').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.tab)));
    $('tut-next').addEventListener('click', () => { if (tutStep < TUTORIAL.length - 1) { tutStep++; renderTutorial(); } else closeTutorial(); });
    $('tut-skip').addEventListener('click', closeTutorial);
    $('howto').addEventListener('click', showTutorial);
    document.querySelectorAll('#beltseg button').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.v === beltView) return;
      setBeltView(b.dataset.v); $('tab-belt').scrollTop = 0; // each view starts at the top
    }));
    $('journal-close').addEventListener('click', closeJournal);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeXp(); closeJournal(); } });
    if (h.version) setText($('version'), h.version);
    $('pod-btn').addEventListener('click', () => h.onWatchPod());
    $('offer-go').addEventListener('click', () => { if (offerGo) offerGo(); });
    $('offer-x').addEventListener('click', hideOffer);
    if (h.onOpenAdPrivacy) $('adprivacy').addEventListener('click', h.onOpenAdPrivacy);
    if (h.onToggleNotify) { $('notify-row').hidden = false; $('notify').addEventListener('click', h.onToggleNotify); }
  }

  return {
    init, update, updateOre, toast, achPop, closeJournal, closeOverlay, showTutorial, showWelcome, setWelcomeOffer, welcomeDoubled, welcomeOpen, showOffer, hideOffer, markNew, setShopVisible, setAdPrivacy: (on) => { $('adprivacy-row').hidden = !on; }, selectTab, resetUpgradeList, resetAchList,
    activeTab: () => activeTab,
  };
}
