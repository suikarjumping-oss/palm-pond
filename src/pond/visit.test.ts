import { describe, expect, it } from 'vitest';
import { REUNION_AWAY_DAYS } from './constants';
import { visitOpening } from './visit';

const NOON = new Date(2026, 10, 21, 12, 0);

describe('visit opening', () => {
  it('stays quiet on a second visit the same day (or the very first one)', () => {
    expect(visitOpening(0, NOON)).toEqual({ reunionDays: 0, banner: null });
  });

  it('gives a daily greeting after a day or two away', () => {
    for (let gap = 1; gap < REUNION_AWAY_DAYS; gap++) {
      const opening = visitOpening(gap, NOON);
      expect(opening.reunionDays).toBe(0);
      expect(opening.banner).toMatchObject({ reunion: false, text: expect.any(String) });
    }
  });

  it('welcomes back after being away long enough, and remembers how long', () => {
    const opening = visitOpening(REUNION_AWAY_DAYS + 4, NOON);
    expect(opening.reunionDays).toBe(REUNION_AWAY_DAYS + 4);
    expect(opening.banner).toMatchObject({ reunion: true, sub: '歡迎回來' });
  });
});
