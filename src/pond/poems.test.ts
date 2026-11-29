import { describe, expect, it } from 'vitest';
import { pickDailyGreeting, pickPondVerse, pickReunionGreeting, type VerseContext } from './poems';

const calm = { windiness: 0, rain: 0 };
const rainy = { windiness: 0, rain: 0.5 };
const base: VerseContext = { season: 'spring', env: calm, darkness: 0, seed: 0 };

describe('pond verses', () => {
  it('is deterministic for the same seed and tolerates odd seeds', () => {
    expect(pickPondVerse(base)).toBe(pickPondVerse(base));
    for (const seed of [-7, 2.9, 1e9]) {
      expect(pickPondVerse({ ...base, seed })).toEqual(expect.any(String));
    }
  });

  it('puts milestones first: newborn, then new adult, then reunion', () => {
    const all = pickPondVerse({ ...base, env: rainy, darkness: 1, hasNewborn: true, hasNewAdult: true, isReunion: true });
    const adult = pickPondVerse({ ...base, env: rainy, darkness: 1, hasNewAdult: true, isReunion: true });
    const reunion = pickPondVerse({ ...base, env: rainy, darkness: 1, isReunion: true });
    expect(new Set([all, adult, reunion]).size).toBe(3);
    expect(pickPondVerse({ ...base, hasNewborn: true })).toBe(all);
  });

  it('prefers rain over night, and night over season', () => {
    const rainNight = pickPondVerse({ ...base, env: rainy, darkness: 1 });
    const rainDay = pickPondVerse({ ...base, env: rainy, darkness: 0 });
    const night = pickPondVerse({ ...base, darkness: 1 });
    expect(rainNight).toBe(rainDay);
    expect(night).not.toBe(rainNight);
    expect(night).not.toBe(pickPondVerse(base));
  });

  it('uses each season’s own lines', () => {
    const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
    const lines = seasons.map((season) => pickPondVerse({ ...base, season }));
    expect(new Set(lines).size).toBe(4);
  });
});

describe('greetings', () => {
  const at = (hour: number, env = calm) => pickDailyGreeting({ hour, env, seed: 0 });

  it('changes with the time of day, and rain overrides the hour', () => {
    const morning = at(6);
    const day = at(12);
    const evening = at(18);
    const night = at(23);
    expect(new Set([morning, day, evening, night]).size).toBe(4);
    expect(at(2)).toBe(night);
    expect(at(9)).toBe(morning);
    expect(at(10)).toBe(day);
    expect(at(17)).toBe(evening);
    expect(at(20)).toBe(night);
    expect(at(6, rainy)).toBe(at(23, rainy));
    expect(at(6, rainy)).not.toBe(morning);
  });

  it('rotates reunion greetings by seed', () => {
    const lines = new Set([0, 1, 2, 3].map((seed) => pickReunionGreeting(seed)));
    expect(lines.size).toBe(3);
    expect(pickReunionGreeting(3)).toBe(pickReunionGreeting(0));
  });
});
