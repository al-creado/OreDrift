/* Line icons (24x24, drawn with the current text colour) for the bottom nav and the tutorial. */
const PATHS = {
  // a rocket
  fleet: '<path d="M12 2.5c3 2.4 4.6 5.9 4.6 9.6v3.4l2.2 2.6H5.2l2.2-2.6v-3.4C7.4 8.4 9 4.9 12 2.5z"/><circle cx="12" cy="10.2" r="1.9"/><path d="M10 19.5l2 2.5 2-2.5"/>',
  // two chevrons pointing up
  ups: '<path d="M5.5 11.5L12 5l6.5 6.5"/><path d="M5.5 19L12 12.5 18.5 19"/>',
  // a trophy
  goals: '<path d="M8 4h8v5.2a4 4 0 0 1-8 0V4z"/><path d="M8 6.2H5.2v1a3 3 0 0 0 3 3"/><path d="M16 6.2h2.8v1a3 3 0 0 1-3 3"/><path d="M12 13.2V17"/><path d="M9 20.5h6"/><path d="M10 17h4v3.5h-4z"/>',
  // a ringed planet
  belt: '<circle cx="12" cy="12" r="5"/><ellipse cx="12" cy="12" rx="10" ry="3.4" transform="rotate(-20 12 12)"/>',
  // a logbook with a bookmark
  captain: '<path d="M6.5 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v14.5H8A1.5 1.5 0 0 0 6.5 21V3.5z"/><path d="M6.5 18.2A1.5 1.5 0 0 1 8 16.7h10.5"/><path d="M10 8h5"/><path d="M10 11h3.5"/>',
  // a flame
  flame: '<path d="M12 2.6c.9 3.1 4.6 5.2 4.6 9.5a4.6 4.6 0 0 1-9.2 0c0-1.9.9-3.3 1.8-4.2.1 1.4.8 2.2 1.7 2.4C10.2 7.4 10.5 4.7 12 2.6z"/>',
  // a bag
  shop: '<path d="M5 8h14l-1.1 12H6.1L5 8z"/><path d="M9 8V6.4a3 3 0 0 1 6 0V8"/>',
  // an ore gem
  ore: '<path d="M12 3l7 6-7 12L5 9z"/><path d="M5 9h14M9.5 9L12 3l2.5 6M9.5 9L12 21l2.5-12"/>',
  // research data: a hexagon with a core
  data: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><circle cx="12" cy="12" r="2.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  // a die, for a risky trip
  die: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/><circle cx="15" cy="9" r="1.1" fill="currentColor"/><circle cx="9" cy="15" r="1.1" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 015 .6c0 1.7-2.6 2-2.6 3.6M12 17.2h.01"/>',
  // a swirl: SIPHON, and the contested sector
  vortex: '<path d="M20 12a8 8 0 11-8-8c3 0 5 2 5 4.5S15 12 12.5 12 9 10.5 9.5 9"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  crate: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  stars: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="2"/>',
  scale: '<path d="M12 4v16M6 20h12M5 8h14"/><path d="M5 8l-2.5 6a3 3 0 005 0zM19 8l-2.5 6a3 3 0 005 0z"/>',
  // output: a lightning bolt
  bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z"/>',
  // a chain link: an uplink
  link: '<path d="M10 14a4 4 0 005.7 0l2.8-2.8a4 4 0 00-5.7-5.7L11.7 6.6"/><path d="M14 10a4 4 0 00-5.7 0l-2.8 2.8a4 4 0 005.7 5.7l1.1-1.1"/>',
  cart: '<path d="M3 4h2l2.4 10.5h9.6L19 7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  comet: '<circle cx="16.5" cy="7.5" r="3.2"/><path d="M14 10L4 20M12.5 8.5L5 14M15.5 12.5L10 20"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  next: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1.4 0 2-1 1.5-2.2-.5-1.2.3-2.3 1.7-2.3H17a4 4 0 004-4c0-5-4-9.5-9-9.5z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/>',
  speaker: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 8v8M20 8v8"/>',
  bell: '<path d="M6 16v-5a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 004 0"/>',
  trash: '<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
  doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
  // a rubber duck, for the secret stat
  duck: '<path d="M5 14c0-3 2.5-5 5.5-5 1 0 1.5-.5 1.5-1.5C12 6 13 5 14.5 5S17 6 17 7.5c0 1-.5 1.5-1.5 2 0 3 .5 4.5 2.5 5-1 3-4 4.5-7.5 4.5S5 17.5 5 14z"/><path d="M17 7.5h2.5"/>',
  // an asteroid with a tap ripple
  tap: '<path d="M6.5 6l5.5-2.5 5.5 2.5 2 5-2.5 5.5-5.5 2-5-2.5L4.5 11z"/><circle cx="10" cy="10.5" r="1.2"/><circle cx="14.2" cy="14.4" r="1.7"/>',
};

export const icon = (name, size = 26) =>
  '<svg class="ico" viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + PATHS[name] + '</svg>';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A small pill with an icon and a value: chip('ore', '+296M'). `cls` adds a modifier like 'dim'. */
export const chip = (name, text = '', cls = '', size = 14) =>
  '<span class="chip' + (cls ? ' ' + cls : '') + '">' + (name ? icon(name, size) : '') + esc(text) + '</span>';

/** The icon for each mission type (daily and weekly): tap, mine ore, hire vessels, catch flyers, finish daily missions. */
export const MISSION_ICON = { tap: 'tap', mine: 'ore', buy: 'cart', comet: 'comet', daily: 'crate' };
