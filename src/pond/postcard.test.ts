import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportPondPostcard } from './postcard';

const ctx = {
  drawImage: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(), fillText: vi.fn(),
  beginPath: vi.fn(), moveTo: vi.fn(), quadraticCurveTo: vi.fn(), stroke: vi.fn(),
};
const createObjectURL = vi.fn(() => 'blob:card');
const revokeObjectURL = vi.fn();
const share = vi.fn();
const canShare = vi.fn();
const png = new Blob(['synthetic PNG'], { type: 'image/png' });

function input() {
  const bgImg = document.createElement('img');
  Object.defineProperties(bgImg, { complete: { value: true, configurable: true }, naturalWidth: { value: 941, configurable: true } });
  return {
    bgImg, pondCanvas: document.createElement('canvas'), darkness: .8,
    dateLabel: '2026.12.14', weatherText: '冬・大雨', verse: '夜深燈影落清池，煩憂暫寄水波裡。',
    filename: '半畝塘-2026-12-14.png',
  };
}

describe('池塘明信片', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    share.mockReset();
    canShare.mockReset().mockReturnValue(true);
    vi.stubGlobal('navigator', { share, canShare });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(png));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('題字不蓋住畫心，將完整實景與池面合成一張圖再分享', async () => {
    const src = input();
    expect(await exportPondPostcard(src)).toBe('shared');
    expect(ctx.drawImage.mock.calls.map(call => call[0])).toEqual([src.bgImg, src.pondCanvas]);
    const [art, fish] = ctx.drawImage.mock.calls;
    expect(fish[1]).toBeGreaterThanOrEqual(art[1]);
    expect(fish[1] + fish[3]).toBeLessThanOrEqual(art[1] + art[3]);
    expect(fish[2] + fish[4]).toBeLessThanOrEqual(art[2] + art[4]);
    expect(ctx.fillText.mock.calls.every(([, x, y]) => x > art[1] + art[3] || y > art[2] + art[4])).toBe(true);
    expect(share.mock.calls[0][0].files[0]).toMatchObject({ name: src.filename, type: 'image/png' });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('取消分享不會再下載也不回報存成功', async () => {
    share.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'));
    expect(await exportPondPostcard(input())).toBe('cancelled');
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it('分享被瀏覽器拒絕時，只下載一份並回收暫存網址', async () => {
    share.mockRejectedValueOnce(new DOMException('unsupported', 'NotAllowedError'));
    expect(await exportPondPostcard(input())).toBe('downloaded');
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runOnlyPendingTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:card');
  });

  it('缺圖與編碼失敗不會下載空白卡', async () => {
    const broken = input();
    Object.defineProperty(broken.bgImg, 'naturalWidth', { value: 0 });
    expect(await exportPondPostcard(broken)).toBe('failed');
    expect(ctx.drawImage).not.toHaveBeenCalled();
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementationOnce(cb => cb(null));
    expect(await exportPondPostcard(input())).toBe('failed');
    expect(share).not.toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });
});
