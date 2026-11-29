import { describe, expect, it } from 'vitest';
import { createAmbientMotes, stepAmbientMotes, type AmbientMote } from './ambient';

/** 固定序列的假亂數，讓結果可重現。 */
function seq(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('ambient motes', () => {
  it('drifts the right thing in each season', () => {
    const rng = seq(0.2, 0.5, 0.8);
    const kinds = (season: Parameters<typeof createAmbientMotes>[0], dark: number) =>
      [...new Set(createAmbientMotes(season, dark, rng).map((m) => m.kind))];
    expect(kinds('spring', 0)).toEqual(['petal']);
    expect(kinds('autumn', 0)).toEqual(['leaf']);
    expect(kinds('winter', 1)).toEqual(['snow']);
    expect(kinds('summer', 0)).toEqual([]);
    expect(kinds('summer', 1)).toEqual(['firefly']);
  });

  it('is reproducible with the same random sequence', () => {
    expect(createAmbientMotes('winter', 0, seq(0.1, 0.7))).toEqual(createAmbientMotes('winter', 0, seq(0.1, 0.7)));
  });

  it('stands still under reduced motion or a zero frame', () => {
    const motes = createAmbientMotes('spring', 0, seq(0.3, 0.6));
    const before = structuredClone(motes);
    stepAmbientMotes(motes, 16, 1, true);
    stepAmbientMotes(motes, 0, 1, false);
    expect(motes).toEqual(before);
  });

  it('wraps falling motes back to the top instead of losing them', () => {
    const snow: AmbientMote = { kind: 'snow', x: 0.5, y: 1.05, vx: 0, vy: 0.5, size: 2, phase: 0, angle: 0, spin: 0 };
    const motes = [snow];
    stepAmbientMotes(motes, 100, 0, false);
    expect(snow.y).toBeLessThan(0);
    expect(snow.x).toBeGreaterThanOrEqual(0);
    expect(snow.x).toBeLessThan(1);
  });

  it('keeps fireflies bouncing inside their band', () => {
    const motes = createAmbientMotes('summer', 1, seq(0.9, 0.1, 0.5, 0.3));
    for (let i = 0; i < 2000; i++) stepAmbientMotes(motes, 100, 0, false);
    for (const m of motes) {
      expect(m.x).toBeGreaterThan(-0.05);
      expect(m.x).toBeLessThan(1.05);
      expect(m.y).toBeGreaterThan(-0.05);
      expect(m.y).toBeLessThan(0.75);
    }
  });

  it('caps a long frame so motes do not teleport after the tab sleeps', () => {
    const a = createAmbientMotes('autumn', 0, seq(0.4));
    const b = structuredClone(a);
    stepAmbientMotes(a, 100, 0, false);
    stepAmbientMotes(b, 60_000, 0, false);
    expect(b).toEqual(a);
  });
});
