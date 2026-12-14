/** 將當下池塘底圖、魚群畫布、夜色與禪意題詞合成乾淨的池塘明信片 PNG。 */
import { lightLantern } from './lantern';
import { NIGHT_MAX_ALPHA, NIGHT_RGB, SITE_TITLE, WATER_BOUNDS } from './constants';

export interface PostcardInput {
  bgImg: HTMLImageElement;
  pondCanvas: HTMLCanvasElement;
  silk?: HTMLImageElement | null;
  darkness: number;
  dateLabel: string;
  weatherText: string;
  verse: string;
  filename: string;
}

export async function exportPondPostcard(input: PostcardInput): Promise<'shared' | 'downloaded' | 'failed'> {
  const { bgImg, pondCanvas, darkness, dateLabel, weatherText, verse, filename } = input;
  const outW = 941;
  const outH = 1672;
  const card = document.createElement('canvas');
  card.width = outW;
  card.height = outH;
  const ctx = card.getContext('2d');
  if (!ctx) return 'failed';

  // 1. 季節底圖
  ctx.drawImage(bgImg, 0, 0, outW, outH);

  // 2. 夜色濾層
  if (darkness > 0) {
    ctx.fillStyle = `rgba(${NIGHT_RGB}, ${darkness * NIGHT_MAX_ALPHA})`;
    ctx.fillRect(0, 0, outW, outH);
    lightLantern(ctx, darkness);
  }

  if (input.silk?.complete && input.silk.naturalWidth > 0) {
    ctx.globalAlpha = 1 - .78 * darkness;
    ctx.drawImage(input.silk, 0, 0, outW, outH);
    ctx.globalAlpha = 1;
  }

  // 3. 湖面與錦鯉畫布
  const wx = (WATER_BOUNDS.left / 100) * outW;
  const wy = (WATER_BOUNDS.top / 100) * outH;
  const ww = (WATER_BOUNDS.width / 100) * outW;
  const wh = (WATER_BOUNDS.height / 100) * outH;
  ctx.drawImage(pondCanvas, wx, wy, ww, wh);

  // 4. 底部淡墨漸層，讓題詞清楚不吃畫面
  const grad = ctx.createLinearGradient(0, outH * 0.78, 0, outH);
  grad.addColorStop(0, 'rgba(10, 20, 22, 0)');
  grad.addColorStop(0.55, 'rgba(10, 20, 22, 0.45)');
  grad.addColorStop(1, 'rgba(10, 20, 22, 0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, outH * 0.78, outW, outH * 0.22);

  // 5. 右上角直書「半畝塘」印記
  const fontBrand = '"Noto Serif TC", "Noto Serif CJK TC", "Songti TC", "PMingLiU", serif';
  // 網路字型是按需下載的；畫進 canvas 前先確定明體到了，否則會退回系統黑體。
  try {
    await Promise.all([
      document.fonts?.load(`500 44px "Noto Serif TC"`, SITE_TITLE),
      document.fonts?.load(`400 24px "Noto Serif TC"`, verse),
    ]);
  } catch {
    /* 沒網路就用後備字型 */
  }
  ctx.save();
  ctx.fillStyle = 'rgba(246, 239, 220, 0.9)';
  ctx.shadowColor = 'rgba(10, 18, 30, 0.6)';
  ctx.shadowBlur = 12;
  ctx.font = `500 44px ${fontBrand}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...SITE_TITLE];
  chars.forEach((ch, idx) => {
    ctx.fillText(ch, outW - 64, 92 + idx * 58);
  });
  ctx.restore();

  // 6. 底部禪味短句與日期天氣
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f6efdc';
  ctx.shadowColor = 'rgba(8, 16, 20, 0.75)';
  ctx.shadowBlur = 10;
  ctx.font = `500 34px ${fontBrand}`;
  ctx.fillText(verse, outW / 2, outH - 122);

  ctx.fillStyle = 'rgba(246, 239, 220, 0.74)';
  ctx.font = `400 24px ${fontBrand}`;
  ctx.fillText(`${dateLabel}・${weatherText}`, outW / 2, outH - 68);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, 'image/png'));
  if (!blob) return 'failed';

  // 手機優先使用原生分享面板（可直接存相簿或傳 LINE 群組）
  try {
    const file = new File([blob], filename, { type: 'image/png' });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ files: [file], title: SITE_TITLE, text: verse });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
  }

  // 退回直接下載
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
