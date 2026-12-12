import { describe, it, expect } from 'vitest';
import { reminderList, REMINDER_IDS } from '../src/native.js';

const NOW = 2_000_000_000_000, MIN = 60 * 1000;
const ids = (list) => list.map((n) => n.id);

describe('reminders', () => {
  it('always include the daily supply drop, and the hold-full note only with a fleet', () => {
    expect(ids(reminderList(NOW, false))).toEqual([1]);
    expect(ids(reminderList(NOW, true))).toEqual([1, 2]);
  });

  it('add an expedition reminder for when the trip returns', () => {
    const at = NOW + 4 * 60 * MIN;
    const list = reminderList(NOW, true, 0, at);
    const trip = list.find((n) => n.id === 4);
    expect(trip.body).toBe('Your expedition is back.');
    expect(trip.schedule.at.getTime()).toBe(at);
    expect(trip.isExactNotification).toBe(false);
  });

  it('skip the expedition reminder when no trip is out or it is about to return', () => {
    expect(ids(reminderList(NOW, false, 0, 0))).toEqual([1]);
    expect(ids(reminderList(NOW, false, 0, NOW + 30 * 1000))).toEqual([1]);
  });

  it('can schedule the pod and the trip together', () => {
    expect(ids(reminderList(NOW, true, NOW + 10 * MIN, NOW + 60 * MIN))).toEqual([1, 2, 3, 4]);
  });

  it('cancel every reminder id, the expedition one included', () => {
    expect(REMINDER_IDS).toEqual([1, 2, 3, 4]);
  });
});
