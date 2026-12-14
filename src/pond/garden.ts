import { NIGHT_MAX_ALPHA, NIGHT_RGB } from './constants';

/**
 * 四張原畫共用座標。只在天色改變時畫一次石燈籠，也把同一束光帶進明信片。
 * 邊界是 941 × 1672 畫心的上半部，不用在每一幀重畫。
 */
function lightLantern(ctx: CanvasRenderingContext2D, darkness: number) {
  if (!darkness) return;
  ctx.save();
  ctx.globalAlpha = darkness;
  ctx.globalCompositeOperation = 'lighter';
  const glow = (x: number, y: number, rx: number, ry: number, strength: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    halo.addColorStop(0, `rgba(255,196,96,${strength})`);
    halo.addColorStop(.27, `rgba(255,168,61,${strength * 0.55})`);
    halo.addColorStop(1, 'rgba(255,143,52,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  glow(324, 232, 152, 126, .22);
  glow(329, 332, 137, 32, .23);
  for (const x of [314, 338]) {
    glow(x, 231, 43, 36, .48);
    ctx.fillStyle = 'rgba(255,217,158,0.76)';
    ctx.fillRect(x - 3, 224, 6, 14);
  }
  ctx.restore();
}

export function paintGarden(
  ctx: CanvasRenderingContext2D,
  bg: HTMLImageElement,
  dark: number,
  silk?: HTMLImageElement | null,
) {
  ctx.drawImage(bg, 0, 0, 941, 1672);
  if (dark > 0) {
    ctx.fillStyle = `rgba(${NIGHT_RGB}, ${dark * NIGHT_MAX_ALPHA})`;
    ctx.fillRect(0, 0, 941, 1672);
    lightLantern(ctx, dark);
  }
  if (silk?.complete && silk.naturalWidth > 0) {
    ctx.globalAlpha = 1 - .78 * dark;
    ctx.drawImage(silk, 0, 0, 941, 1672);
    ctx.globalAlpha = 1;
  }
}
