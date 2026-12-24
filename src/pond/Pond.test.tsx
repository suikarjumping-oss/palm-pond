import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Pond from './Pond';
import { SITE_TITLE } from './constants';
import { createPondStore, type KeyValue, type PondStore } from './store';

const HINT = '點水面撒一點飼料';
const NOW = () => new Date(2026, 10, 21, 12, 0);

function memoryStore(): PondStore {
  const data = new Map<string, string>();
  const kv: KeyValue = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
  return createPondStore(kv);
}

function tapWater(water: HTMLElement, clientX: number, clientY: number, pointerId = 1) {
  fireEvent.pointerDown(water, { pointerId, clientX, clientY });
  fireEvent.pointerUp(water, { pointerId, clientX, clientY });
}

describe('Pond', () => {
  beforeEach(() => {
    window.localStorage.clear();
    // 魚的位置是亂數；固定全部放在池心，點角落才一定是撒飼料、不會剛好點到魚。
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the title and a first-visit hint that goes away after feeding', () => {
    const store = memoryStore();
    const feed = vi.spyOn(store, 'feed');
    render(<Pond store={store} now={NOW} />);
    expect(screen.getByRole('heading', { name: SITE_TITLE })).toBeInTheDocument();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    const water = screen.getByLabelText('池面，點一下撒飼料');
    tapWater(water, 2, 2);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
    expect(feed).toHaveBeenCalledTimes(1);
    expect(feed.mock.calls[0][0]).toBe('2026-11-21');
  });

  it('records a feed day only once per visit day', () => {
    const store = memoryStore();
    const feed = vi.spyOn(store, 'feed');
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1020)
      .mockReturnValueOnce(5000)
      .mockReturnValueOnce(5020);
    render(<Pond store={store} now={NOW} />);
    const water = screen.getByLabelText('池面，點一下撒飼料');
    tapWater(water, 2, 2);
    tapWater(water, 3, 3);
    expect(feed).toHaveBeenCalledTimes(1);
  });

  it('toggles pond status card from the title and lets users rename a fish inside it', () => {
    const store = memoryStore();
    render(<Pond store={store} now={NOW} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    const titleBtn = screen.getByRole('button', { name: SITE_TITLE });
    fireEvent.click(titleBtn);
    expect(screen.getByLabelText('池塘近況')).toBeInTheDocument();

    const firstFishBtn = screen.getByRole('button', { name: '小紅' });
    fireEvent.click(firstFishBtn);
    const input = screen.getByLabelText('新名字');
    fireEvent.change(input, { target: { value: '阿紅' } });
    fireEvent.click(screen.getByRole('button', { name: '存' }));
    expect(screen.getByRole('button', { name: '阿紅' })).toBeInTheDocument();

    fireEvent.click(titleBtn);
    expect(screen.queryByLabelText('池塘近況')).not.toBeInTheDocument();
  });

  it('restores a pond from a backup code pasted into the status card', async () => {
    const source = memoryStore();
    source.renameFish('koi-1', '阿福');
    const code = source.exportCode();

    render(<Pond store={memoryStore()} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: SITE_TITLE }));
    const box = screen.getByPlaceholderText('貼上先前備份的紀錄文字');

    fireEvent.change(box, { target: { value: 'not a code' } });
    fireEvent.click(screen.getByRole('button', { name: '匯入還原' }));
    expect(screen.getByText('沒有還原成功，請確認紀錄複製完整、裝置還有空間')).toBeInTheDocument();

    fireEvent.change(box, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: '匯入還原' }));
    expect(screen.getByText('已還原池塘紀錄')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '阿福' })).toBeInTheDocument();
  });
});

describe('Pond 長時間開著', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('跨日回到畫面也算來訪，下次重開不會誤判久別重逢', () => {
    const store = memoryStore();
    let today = new Date(2026, 10, 21, 12, 0);
    const now = () => today;
    render(<Pond store={store} now={now} />);
    today = new Date(2026, 10, 25, 12, 0);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(store.recordVisit('2026-11-26')).toBe(1);
  });

  it('只換螢幕像素密度、版面大小沒變時，畫布跟著重設', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('devicePixelRatio', 2);
    render(<Pond store={memoryStore()} now={NOW} />);
    const canvas = screen.getByLabelText<HTMLCanvasElement>('池面，點一下撒飼料');
    expect(canvas.width).toBe(200);
    vi.stubGlobal('devicePixelRatio', 1);
    act(() => { frames.at(-1)!(16); });
    expect(canvas.width).toBe(100);
  });
});

describe('Pond zoom', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 100, height: 200, right: 100, bottom: 200, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  it('the magnifier zooms in and back out', () => {
    render(<Pond store={memoryStore()} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: '放大' }));
    const out = screen.getByRole('button', { name: '縮回全景' });
    expect(document.querySelector<HTMLElement>('.pp-zoom')!.style.transform).toContain('scale(1.8)');
    fireEvent.click(out);
    expect(screen.getByRole('button', { name: '放大' })).toBeInTheDocument();
    expect(document.querySelector<HTMLElement>('.pp-zoom')!.style.transform).toContain('scale(1)');
  });

  it('two fingers zoom without scattering food even on the first finger', () => {
    const store = memoryStore();
    const feed = vi.spyOn(store, 'feed');
    render(<Pond store={store} now={NOW} />);
    const water = screen.getByLabelText('池面，點一下撒飼料');
    fireEvent.pointerDown(water, { pointerId: 1, pointerType: 'touch', clientX: 40, clientY: 100 });
    fireEvent.pointerDown(water, { pointerId: 2, pointerType: 'touch', clientX: 60, clientY: 100 });
    fireEvent.pointerMove(water, { pointerId: 2, pointerType: 'touch', clientX: 80, clientY: 100 });
    fireEvent.pointerUp(water, { pointerId: 1, pointerType: 'touch', clientX: 40, clientY: 100 });
    fireEvent.pointerUp(water, { pointerId: 2, pointerType: 'touch', clientX: 80, clientY: 100 });
    expect(feed).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '縮回全景' })).toBeInTheDocument();
  });

  it('滾輪捲小抄時不會順便縮放池子', () => {
    render(<Pond store={memoryStore()} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: SITE_TITLE }));
    fireEvent.wheel(screen.getByLabelText('池塘近況'), { deltaY: -300, clientX: 50, clientY: 100 });
    expect(screen.getByRole('button', { name: '放大' })).toBeInTheDocument();
  });

  it('滑鼠拖到畫面外放開後，移回來不會黏著平移', () => {
    render(<Pond store={memoryStore()} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: '放大' }));
    const water = screen.getByLabelText('池面，點一下撒飼料');
    const layer = document.querySelector<HTMLElement>('.pp-zoom')!;
    fireEvent.pointerDown(water, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 100 });
    fireEvent.pointerMove(water, { pointerId: 1, pointerType: 'mouse', clientX: 40, clientY: 90 });
    fireEvent.pointerOut(document.querySelector('main')!, { pointerId: 1, pointerType: 'mouse', relatedTarget: document.body });
    const left = layer.style.transform;
    fireEvent.pointerMove(water, { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 40 });
    expect(layer.style.transform).toBe(left);
  });

  it('dragging while zoomed pans without scattering food', () => {
    const store = memoryStore();
    const feed = vi.spyOn(store, 'feed');
    render(<Pond store={store} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: '放大' }));
    const water = screen.getByLabelText('池面，點一下撒飼料');
    const before = document.querySelector<HTMLElement>('.pp-zoom')!.style.transform;
    fireEvent.pointerDown(water, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 100 });
    fireEvent.pointerMove(water, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 20, clientY: 70 });
    fireEvent.pointerUp(water, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 20, clientY: 70 });
    expect(document.querySelector<HTMLElement>('.pp-zoom')!.style.transform).not.toBe(before);
    expect(feed).not.toHaveBeenCalled();
  });
});
