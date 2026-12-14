import { describe, it, expect } from 'vitest';
import { icon, chip, MISSION_ICON } from '../src/icons.js';
import { MISSION_TYPES } from '../src/data.js';
import { WEEKLY_TYPES } from '../src/logic.js';

describe('icons', () => {
  it('every new icon name renders an svg', () => {
    for (const n of ['ore', 'data', 'clock', 'shield', 'die', 'help', 'vortex', 'crate', 'stars', 'scale', 'bolt', 'lock', 'star', 'link', 'cart', 'comet', 'swap', 'check', 'grid', 'next', 'play', 'gear', 'palette', 'speaker', 'music', 'vibrate', 'bell', 'trash', 'doc', 'flag', 'duck']) {
      const s = icon(n);
      expect(s, n).toContain('<svg');
      expect(s, n).toContain('viewBox="0 0 24 24"');
      expect(s, n).not.toContain('undefined');
    }
  });

  it('chip escapes its text and keeps the class', () => {
    const c = chip('ore', '<b>1</b> & "x"', 'dim');
    expect(c).toContain('class="chip dim"');
    expect(c).toContain('&lt;b&gt;1&lt;/b&gt; &amp; &quot;x&quot;');
    expect(c).not.toContain('<b>');
  });

  it('chip with no text is just an icon', () => {
    const c = chip('clock');
    expect(c).toContain('class="chip"');
    expect(c).toContain('<svg');
    expect(c.replace(/<svg[\s\S]*<\/svg>/, '')).toBe('<span class="chip"></span>');
  });

  it('chip sizes its icon', () => {
    expect(chip('data', '2', '', 18)).toContain('width="18"');
  });

  it('gives every mission type, daily and weekly, an icon that exists', () => {
    for (const t of new Set([...MISSION_TYPES, ...WEEKLY_TYPES])) {
      expect(MISSION_ICON[t], t).toBeTruthy();
      expect(icon(MISSION_ICON[t]), t).toContain('<svg');
    }
  });
});
