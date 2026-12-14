import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Pond from './Pond';
import { createPondStore, STORAGE_KEY } from './store';

const today = '2026-12-13';
const now = () => new Date(2026, 11, 13, 12);
const fish = { id: 'one', slug: null, seed: 4, name: '白茶', pattern: 'solid', bornOn: null };
const pond = { v: 1, fedDays: ['2026-12-10'], fish: [fish] };
const code = JSON.stringify(pond);
function disk(text: string | null = null) {
  const disk = {
    raw: text,
    denyRead: false,
    denyWrite: false,
    getItem(): string | null {
      if (disk.denyRead) throw Error('read');
      return disk.raw;
    },
    setItem: vi.fn((_key: string, value: string) => {
      if (disk.denyWrite) throw Error('quota');
      disk.raw = value;
    }),
  };
  return disk;
}

const open = () => fireEvent.click(screen.getByRole('button', { name: '半畝塘' }));
const water = () => screen.getByLabelText('池面，點一下撒飼料');
function toss() {
  fireEvent.pointerDown(water(), { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerUp(water(), { pointerId: 1, clientX: 0, clientY: 0 });
}
describe('存檔確實落地', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it.each(['', '{broken', JSON.stringify({ ...pond, v: 2 }),
    JSON.stringify({ ...pond, fish: [fish, { broken: true }] }),
    JSON.stringify({ ...pond, fish: [fish, fish] }),
    JSON.stringify({ ...pond, fedDays: ['2026-02-30'] }),
    JSON.stringify({ ...pond, grownNotified: ['missing'] }),
  ])('無法完整讀取的原文一位也不改：%#', (raw) => {
    const d = disk(raw);
    const store = createPondStore(d);
    render(<Pond store={store} now={now} />);
    toss(); open();
    expect(store.renameFish('one', '茶')).toBe(false);
    expect(store.importCode(code)).toBe(false);
    expect(d.setItem).not.toHaveBeenCalled();
    expect(d.raw).toBe(raw);
    expect(screen.getByText(/原紀錄已保留/)).toBeInTheDocument();
  });

  it('失去讀取權時不可拿預設池覆蓋；正常開名冊也不寫入', () => {
    const d = disk(code), store = createPondStore(d);
    store.open();
    expect(d.setItem).not.toHaveBeenCalled();
    d.denyRead = true;
    expect(() => store.open()).not.toThrow();
    store.recordVisit(today);
    expect(store.importCode(code)).toBe(false);
    expect(d.setItem).not.toHaveBeenCalled();
    expect(d.raw).toBe(code);
  });

  it('寫入失敗不宣告改名、匯入或出生；部分損壞備份整份退回', () => {
    const d = disk(code), store = createPondStore(d);
    expect(store.importCode(JSON.stringify({ ...pond, fish: [fish, {}] }))).toBe(false);
    store.feed('2026-12-11', () => 1);
    d.denyWrite = true;
    expect(store.renameFish('one', '茶')).toBe(false);
    expect(store.importCode(code)).toBe(false);
    expect(store.feed(today, () => 0)).toBeNull();
    expect(store.stats(today).fedToday).toBe(false);
    d.denyWrite = false;
    expect(store.feed(today, () => 0)).not.toBeNull();
    expect(store.open()).toHaveLength(2);
  });

  it('寫入遭瀏覽器擋下時不冒充成功；備份輸入仍在，解禁後可貼回', () => {
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function(this: Storage, k, v) {
      if (k === STORAGE_KEY) throw Error('quota');
      return real.call(this, k, v);
    });
    render(<Pond now={now} />);
    open();
    const box = screen.getByPlaceholderText('貼上先前備份的紀錄文字');
    fireEvent.change(box, { target: { value: code } });
    const restore = screen.getByRole('button', { name: '匯入還原' });
    fireEvent.click(restore);
    expect(screen.queryByText('已還原池塘紀錄')).toBeNull();
    expect(box).toHaveValue(code);
    spy.mockRestore();
    fireEvent.click(restore);
    expect(box).toHaveValue('');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).fish).toEqual([fish]);
  });

  it('真的會換池才確認，取消保留原池和完整輸入', () => {
    const d = disk(code);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Pond store={createPondStore(d)} now={now} />);
    open();
    const before = d.raw;
    const box = screen.getByPlaceholderText('貼上先前備份的紀錄文字');
    const restore = screen.getByRole('button', { name: '匯入還原' });
    fireEvent.change(box, { target: { value: 'bad' } });
    fireEvent.click(restore);
    expect(ask).not.toHaveBeenCalled();
    const next = JSON.stringify({ ...pond, fish: [{ ...fish, name: '春茶' }] });
    fireEvent.change(box, { target: { value: next } });
    fireEvent.click(restore);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(d.raw).toBe(before);
    expect(box).toHaveValue(next);
    ask.mockReturnValue(true);
    fireEvent.click(restore);
    expect(JSON.parse(d.raw!).fish[0].name).toBe('春茶');
    expect(box).toHaveValue('');
  });

  it('改名失敗保留正在編輯的名字', () => {
    const d = disk(code);
    render(<Pond store={createPondStore(d)} now={now} />);
    open();
    fireEvent.click(screen.getByRole('button', { name: fish.name }));
    const input = screen.getByLabelText('新名字');
    fireEvent.change(input, { target: { value: '茉莉' } });
    d.denyWrite = true;
    fireEvent.click(screen.getByRole('button', { name: '存' }));
    expect(screen.getByLabelText('新名字')).toHaveValue('茉莉');
    expect(JSON.parse(d.raw!).fish).toEqual([fish]);
  });

  it('不必再餵，短暫失敗同日補記且只算一次', () => {
    vi.useFakeTimers();
    const d = disk(code);
    render(<Pond store={createPondStore(d)} now={now} />);
    d.denyWrite = true;
    toss();
    expect(JSON.parse(d.raw!).fedDays).toEqual(pond.fedDays);
    d.denyWrite = false;
    act(() => vi.advanceTimersByTime(5000));
    expect(JSON.parse(d.raw!).fedDays).toEqual([...pond.fedDays, today]);
    const writes = d.setItem.mock.calls.length;
    toss();
    expect(d.setItem).toHaveBeenCalledTimes(writes);
  });

  it('重試不重抽出生機率，其他分頁換過池子則不寫', () => {
    const d = disk(code), store = createPondStore(d);
    store.feed('2026-12-11', () => 1);
    d.denyWrite = true;
    store.feed(today, () => 0);
    d.denyWrite = false;
    expect(store.feed(today, () => 1)).not.toBeNull();
    d.denyWrite = true;
    store.feed('2026-12-14', () => 1);
    d.denyWrite = false;
    d.raw = code;
    expect(store.retryFeed('2026-12-14')).toBeNull();
    expect(d.raw).toBe(code);
  });

  it('寫入無聲失敗時也不能顯示成功', () => {
    const store = createPondStore({ getItem: () => null, setItem: () => {} });
    expect(store.importCode(code)).toBe(false);
  });

  it('失敗後跨日不把前一天的動作算成今天的餵食', () => {
    vi.useFakeTimers();
    const d = disk(code);
    let t = now();
    render(<Pond store={createPondStore(d)} now={() => t} />);
    d.denyWrite = true;
    toss();
    t = new Date(2026, 11, 14, 1);
    d.denyWrite = false;
    act(() => vi.advanceTimersByTime(5000));
    expect(JSON.parse(d.raw!).fedDays).toEqual(pond.fedDays);
  });
});
