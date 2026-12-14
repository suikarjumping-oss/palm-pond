import { describe, expect, it } from 'vitest';
import { KOI_PROFILES } from './constants';
import { createKoiRenderer } from './draw';
import { initLake } from './engine';

const W = 350;
const H = 405;
const profile = KOI_PROFILES[0];

function captureTurn(startMs: number, ticks: readonly number[]) {
  const renderer = createKoiRenderer();
  const lake = initLake([profile], () => 0.5);
  const angles: number[] = [];
  const noop = () => undefined;
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_, key) {
      if (key === 'rotate') return (angle: number) => angles.push(angle);
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop: noop });
      return noop;
    },
  });
  return ticks.map((tick, index) => {
    const fish = lake.fish[0];
    fish.x = 0.42 + index * 0.002;
    fish.y = 0.44 + index * 0.001;
    fish.heading = 0.35 + index * 0.035;
    fish.turnRate = 0.9 + index * 0.06;
    fish.speed = profile.speed * (1 + index * 0.055);
    angles.length = 0;
    renderer(ctx, lake, [profile], [], W, H, startMs + tick, false, 900);
    // 前四個 rotate 是成對的鰭；第五個是尾鰭，後面還可能有花紋。
    return angles.slice(0, 5);
  });
}

describe('魚身游動的時間基準', () => {
  it('同一次轉彎，頁面開久了也不會把鰭甩到不同角度', () => {
    const ticks = [0, 16, 32, 48, 64, 80, 96, 112];
    const early = captureTurn(200, ticks);
    const later = captureTurn(122_200, ticks);
    expect(early.every((frame) => frame.length === 5)).toBe(true);
    expect(early.at(-1)).not.toEqual(early[0]);
    expect(later).toEqual(early);
  });

  it('回到前景的一筆長間隔不會快轉整段魚尾動畫', () => {
    const ticks = [0, 16, 32, 48, 64, 80];
    const oneMissedFrame = captureTurn(200, [0, 16, 32, 96, 112, 128]);
    const background = captureTurn(200, [0, 16, 32, 60_032, 60_048, 60_064]);
    expect(captureTurn(200, ticks)).not.toEqual(oneMissedFrame);
    expect(background).toEqual(oneMissedFrame);
  });
});
