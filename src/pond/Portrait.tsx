import { useEffect, useRef } from 'react';
import type { KoiProfile } from './constants';
import { createKoiRenderer } from './draw';
import { initLake } from './engine';

/** 名冊裡畫的就是牠，沿用魚身繪製和斑紋種子，不另造一組圖示或動畫。 */
export default function Portrait({ profile }: { profile: KoiProfile }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const specimen = { ...profile, size: 0.77 };
    const lake = initLake([specimen], () => .5);
    Object.assign(lake.fish[0], { x: 0.81, y: 0.28, z: 0.95, heading: -0.54 });
    createKoiRenderer()(ctx, lake, [specimen], [], 144, 144, 150, true, 900);
  }, [profile]);
  return <canvas className="pp-portrait" width={144} height={144} aria-hidden="true" ref={ref} />;
}
