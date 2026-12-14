/** 將當下的池景裱成一張獨立的紙卡，不把題詞或介面疊在游魚上。 */
import { NIGHT_MAX_ALPHA, NIGHT_RGB, SITE_TITLE, WATER_BOUNDS } from './constants';

export interface PostcardInput {
  bgImg: HTMLImageElement;
  pondCanvas: HTMLCanvasElement;
  darkness: number;
  dateLabel: string;
  weatherText: string;
  verse: string;
  filename: string;
}

const CARD = { width: 1080, height: 1652 };
const ART = { x: 50, y: 50, width: 820, height: 820 * 1672 / 941 };
const TYPE = '"Noto Serif TC", "Noto Serif CJK TC", "Songti TC", "PMingLiU", serif';
type ExportResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

function verticalText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, advance: number) {
  [...text].forEach((ch, i) => ctx.fillText(ch, x, y + i * advance));
}

function paintCard(ctx: CanvasRenderingContext2D, input: PostcardInput) {
  const { bgImg, pondCanvas, darkness, dateLabel, weatherText, verse } = input;
  const { x, y, width: w, height: h } = ART;
  const dark = Math.max(0, Math.min(1, darkness));
  ctx.fillStyle = dark >= 0.5 ? '#eeeadd' : '#f6f0e2';
  ctx.fillRect(0, 0, CARD.width, CARD.height);

  // 原畫與動態魚影用同一組池面座標；保留完整岸線與池水，不裁圖、不壓字。
  ctx.drawImage(bgImg, x, y, w, h);
  if (dark > 0) {
    ctx.fillStyle = `rgba(${NIGHT_RGB}, ${dark * NIGHT_MAX_ALPHA})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.drawImage(pondCanvas, x + WATER_BOUNDS.left * w / 100, y + WATER_BOUNDS.top * h / 100,
    WATER_BOUNDS.width * w / 100, WATER_BOUNDS.height * h / 100);
  ctx.strokeStyle = '#343e3233';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - .5, y - .5, w + 1, h + 1);

  // 右側題跋從右往左讀；標題與兩行詩之間留出呼吸，不再蓋住魚。
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#273f35';
  ctx.font = `500 64px ${TYPE}`;
  verticalText(ctx, SITE_TITLE, 974, 126, 85);
  ctx.fillStyle = '#625e4e';
  const [first, ...rest] = verse.replace(/[。！？]$/u, '').split('，');
  const lines = rest.length ? [first, rest.join('，')] : [first];
  const longest = Math.max(1, ...lines.map(line => [...line].length));
  const advance = Math.min(50, 670 / longest);
  ctx.font = `400 ${Math.min(38, Math.floor(advance * .82))}px ${TYPE}`;
  lines.forEach((line, i) => verticalText(ctx, line, lines.length === 1 ? 974 : 1000 - i * 51, 560 + i * 45, advance));

  // 一方朱印，兩筆水紋；和題跋同列，不另加標籤或浮水印。
  ctx.fillStyle = '#a54b39';
  ctx.fillRect(951, 1407, 46, 46);
  ctx.strokeStyle = '#f6f0e2';
  ctx.lineWidth = 2;
  ctx.strokeRect(956, 1412, 36, 36);
  ctx.beginPath();
  ctx.moveTo(961, 1429);
  ctx.quadraticCurveTo(974, 1417, 987, 1429);
  ctx.moveTo(961, 1438);
  ctx.quadraticCurveTo(974, 1426, 987, 1438);
  ctx.stroke();

  const footerY = 1577;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#273f35';
  ctx.font = `500 33px ${TYPE}`;
  ctx.fillText(dateLabel, x, footerY);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#625e4e';
  ctx.font = `400 31px ${TYPE}`;
  ctx.fillText(weatherText, ART.x + ART.width, footerY);
}

export async function exportPondPostcard(input: PostcardInput): Promise<ExportResult> {
  const { bgImg, pondCanvas, verse, filename } = input;
  // 還沒載好原畫時不要存出一張空白卡，也不要等外部字型吃掉點擊授權。
  if (!bgImg.complete || !bgImg.naturalWidth || !pondCanvas.width || !pondCanvas.height) return 'failed';
  let blob: Blob | null;
  try {
    const card = document.createElement('canvas');
    card.width = CARD.width;
    card.height = CARD.height;
    const ctx = card.getContext('2d');
    if (!ctx) return 'failed';
    paintCard(ctx, input);
    blob = await new Promise<Blob | null>(resolve => card.toBlob(resolve, 'image/png'));
  } catch {
    return 'failed';
  }
  if (!blob) return 'failed';

  try {
    if (typeof navigator.share === 'function') {
      const files = [new File([blob], filename, { type: 'image/png' })];
      if (!navigator.canShare || navigator.canShare({ files })) {
        await navigator.share({ files, title: SITE_TITLE, text: verse });
        return 'shared';
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    // 不支援分享檔案或已失去手勢授權時，回到下載。
  }

  let url: string | undefined;
  const link = document.createElement('a');
  try {
    url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    return 'downloaded';
  } catch {
    return 'failed';
  } finally {
    link.remove();
    if (url) {
      const savedUrl = url;
      window.setTimeout(() => URL.revokeObjectURL(savedUrl), 30_000);
    }
  }
}
