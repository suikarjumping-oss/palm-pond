import { describe, expect, it } from 'vitest';
import { readRoster, visibleProfiles } from './roster';
import { createPondStore, type KeyValue } from './store';

function memory(): KeyValue {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const always = () => 0;

describe('pond roster', () => {
  it('splits every fish into home or away, and the pond shows exactly the home ones', () => {
    const store = createPondStore(memory());
    for (const day of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']) {
      const roster = readRoster(store, day, 0);
      const ids = [...roster.home, ...roster.away].map((fish) => fish.id).sort();
      expect(ids).toEqual(store.open().map((row) => row.id).sort());
      expect(roster.away.length).toBeGreaterThan(0);
      expect(visibleProfiles(store.open(), day).map((p) => p.id)).toEqual(roster.home.map((fish) => fish.id));
    }
  });

  it('keeps a fry home on its birthday', () => {
    const store = createPondStore(memory());
    store.feed('2026-11-01', always);
    store.feed('2026-11-02', always);
    const fryId = store.feed('2026-11-03', always)!;
    expect(fryId).not.toBeNull();
    const roster = readRoster(store, '2026-11-03', 0);
    expect(roster.home.map((fish) => fish.id)).toContain(fryId);
    expect(roster.home.find((fish) => fish.id === fryId)).toMatchObject({ bornOn: '2026-11-03' });
  });

  it('carries stats and the reunion gap through', () => {
    const store = createPondStore(memory());
    store.feed('2026-11-01', () => 0.99);
    const roster = readRoster(store, '2026-11-01', 5);
    expect(roster.reunionDays).toBe(5);
    expect(roster.stats).toMatchObject({ totalFedDays: 1, fedToday: true });
  });
});
