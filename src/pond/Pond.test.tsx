import { fireEvent, render, screen } from '@testing-library/react';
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
    // 固定初始魚位：100px 的測試畫布上，角落也可能打中魚身。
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

  it('同一個角落若剛好有魚，只顯示牠的名字、不餵食', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const store = memoryStore();
    render(<Pond store={store} now={NOW} />);
    tapWater(screen.getByLabelText('池面，點一下撒飼料'), 2, 2);
    expect(document.querySelector('.pp-name')).toBeInTheDocument();
    expect(store.stats('2026-11-21').fedToday).toBe(false);
  });

  it('鍵盤餵食不需觸控，連按的重複事件不會多餵', () => {
    const store = memoryStore();
    render(<Pond store={store} now={NOW} />);
    const lake = screen.getByRole('button', { name: '池面，點一下撒飼料' });
    fireEvent.keyDown(lake, { key: ' ', repeat: true });
    expect(store.stats('2026-11-21').fedToday).toBe(false);
    fireEvent.keyDown(lake, { key: 'Enter' });
    expect(store.stats('2026-11-21').fedToday).toBe(true);
  });

  it('點在家魚肖像會找到該魚，既不改名也不撒飼料', () => {
    const store = memoryStore();
    render(<Pond store={store} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: SITE_TITLE }));
    const portrait = screen.getAllByRole('button', { name: /^在水面找/ })[0];
    const name = portrait.getAttribute('aria-label')!.replace('在水面找', '');
    fireEvent.click(portrait);
    expect(screen.queryByLabelText('池塘近況')).toBeNull();
    expect(document.querySelector('.pp-name')).toHaveTextContent(name);
    const tag = document.querySelector('.pp-name')!;
    expect(tag.closest('.pp-water')).toBeNull();
    expect(tag.closest('.pp-name-layer')).not.toBeNull();
    expect(store.stats('2026-11-21').fedToday).toBe(false);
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
    expect(screen.getByText('紀錄格式不正確，請確認是否完整複製')).toBeInTheDocument();

    fireEvent.change(box, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: '匯入還原' }));
    expect(screen.getByText('已還原池塘紀錄')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '阿福' })).toBeInTheDocument();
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
