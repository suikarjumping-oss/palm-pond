import { describe, expect, it } from 'vitest';
import { FRY_START, GROW_DAYS, KOI_PROFILES } from './constants';
import { awayToday, growthStage, personalityNote, profilesFromRows, type FishRow } from './fish';

describe('fish', () => {
  it('keeps founder looks and names', () => {
    const [profile] = profilesFromRows([
      { id: 'koi-1', slug: 'koi-1', name: '小紅', pattern: 'kohaku', seed: 1, bornOn: null, grownDays: GROW_DAYS },
    ]);
    expect(profile).toMatchObject({ ...KOI_PROFILES[0], markSeed: 'koi-1' });
  });

  it('fry start small and grow to adult size in GROW_DAYS', () => {
    const row: FishRow = { id: 'f', slug: null, name: '抹茶', pattern: 'shusui', seed: 42, bornOn: '2026-11-01', grownDays: 0 };
    const baby = profilesFromRows([row])[0];
    const adult = profilesFromRows([{ ...row, grownDays: GROW_DAYS }])[0];
    expect(baby.size / adult.size).toBeCloseTo(FRY_START);
    expect(growthStage(row).stage).toBe('fry');
    expect(growthStage({ ...row, grownDays: GROW_DAYS }).stage).toBe('adult');
    expect(personalityNote(adult).length).toBeGreaterThan(0);
  });

  it('sends one or two fish out each day, nobody when the pond is small', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `fish-${i}`);
    const a = awayToday(ids, '2026-11-01');
    const b = awayToday(ids, '2026-11-02');
    expect(a.length).toBeGreaterThanOrEqual(1);
    expect(a.length).toBeLessThanOrEqual(2);
    expect(a).not.toEqual(b);
    expect(awayToday(ids, '2026-11-01')).toEqual(a);
    expect(awayToday(ids.slice(0, 4), '2026-11-01')).toEqual([]);
  });

  it('never sends protected (newborn) fish away on their birthday', () => {
    const ids = ['fry-2026-11-01-1', ...Array.from({ length: 8 }, (_, i) => `koi-${i + 1}`)];
    const protectedIds = new Set(['fry-2026-11-01-1']);
    for (let day = 1; day <= 20; day++) {
      const dateKey = `2026-11-${String(day).padStart(2, '0')}`;
      expect(awayToday(ids, dateKey, protectedIds)).not.toContain('fry-2026-11-01-1');
    }
  });
});
