/** 季節漂浮物（花瓣、螢火蟲、楓葉、細雪）與指尖滑過水面的微光水痕。 */
import type { Season } from './sky';

export type AmbientKind = 'petal' | 'firefly' | 'leaf' | 'snow';

export interface AmbientMote {
  kind: AmbientKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  angle: number;
  spin: number;
}

export interface WaterTrail {
  x: number;
  y: number;
  at: number;
}

export const TRAIL_LIFETIME_MS = 750;

export function createAmbientMotes(season: Season, dark: number, rng: () => number): AmbientMote[] {
  const motes: AmbientMote[] = [];
  if (season === 'spring') {
    for (let i = 0; i < 4; i++) {
      motes.push({
        kind: 'petal',
        x: rng(),
        y: rng(),
        vx: 0.006 + rng() * 0.008,
        vy: 0.008 + rng() * 0.008,
        size: 3.5 + rng() * 2.5,
        phase: rng() * Math.PI * 2,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.9,
      });
    }
  } else if (season === 'autumn') {
    for (let i = 0; i < 3; i++) {
      motes.push({
        kind: 'leaf',
        x: rng(),
        y: rng(),
        vx: 0.005 + rng() * 0.007,
        vy: 0.007 + rng() * 0.006,
        size: 5 + rng() * 2.5,
        phase: rng() * Math.PI * 2,
        angle: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.6,
      });
    }
  } else if (season === 'winter') {
    for (let i = 0; i < 7; i++) {
      motes.push({
        kind: 'snow',
        x: rng(),
        y: rng(),
        vx: (rng() - 0.5) * 0.006,
        vy: 0.012 + rng() * 0.012,
        size: 1.4 + rng() * 1.4,
        phase: rng() * Math.PI * 2,
        angle: 0,
        spin: 0,
      });
    }
  } else if (season === 'summer' && dark >= 0.4) {
    for (let i = 0; i < 4; i++) {
      motes.push({
        kind: 'firefly',
        x: 0.1 + rng() * 0.8,
        y: 0.05 + rng() * 0.55,
        vx: (rng() - 0.5) * 0.012,
        vy: (rng() - 0.5) * 0.008,
        size: 2.2 + rng() * 1.4,
        phase: rng() * Math.PI * 2,
        angle: 0,
        spin: 0,
      });
    }
  }
  return motes;
}

export function stepAmbientMotes(
  motes: AmbientMote[],
  dtMs: number,
  windiness: number,
  reducedMotion: boolean,
): void {
  if (reducedMotion || dtMs <= 0) return;
  const sec = Math.min(dtMs, 100) / 1000;
  const windPush = windiness * 0.02;
  for (const m of motes) {
    m.phase += sec * (m.kind === 'firefly' ? 1.8 : 1.1);
    m.angle += m.spin * sec;
    if (m.kind === 'firefly') {
      m.x += (m.vx + Math.sin(m.phase * 0.7) * 0.008) * sec;
      m.y += (m.vy + Math.cos(m.phase * 0.5) * 0.006) * sec;
      if (m.x < 0.05 || m.x > 0.95) m.vx = -m.vx;
      if (m.y < 0.03 || m.y > 0.65) m.vy = -m.vy;
    } else {
      m.x += (m.vx + windPush + Math.sin(m.phase) * 0.005) * sec;
      m.y += m.vy * sec;
      if (m.x > 1.06) m.x = -0.05;
      if (m.x < -0.06) m.x = 1.05;
      if (m.y > 1.06) {
        m.y = -0.05;
        m.x = (m.x + 0.37) % 1;
      }
    }
  }
}
