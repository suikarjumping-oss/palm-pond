import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanName, createPondStore, parseSave, STORAGE_KEY, type KeyValue } from './store';
import { createPondAudio } from './sound';

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const fish = (over: Record<string, unknown> = {}) => ({
  id: 'koi-1', slug: 'koi-1', name: '小紅', pattern: 'kohaku', seed: 1, bornOn: null, ...over,
});

const encode = (obj: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `POND1:${btoa(bin)}`;
};

describe('別人給的備份碼', () => {
  it('名字去掉控制字元與雙向覆寫字元並截到 12 字', () => {
    expect(cleanName('  小‮ｇｇ\u0000紅​ ')).toBe('小ｇｇ紅');
    expect(cleanName('一二三四五六七八九十十一十二')).toHaveLength(12);
    const save = parseSave(JSON.stringify({ v: 1, fedDays: [], fish: [fish({ name: `‮${'長'.repeat(5000)}` })] }))!;
    expect(save.fish[0].name).toBe('長'.repeat(12));
  });

  it('emoji 組合字（零寬連接符）照樣保留', () => {
    expect(cleanName('🐟👨\u200d👩\u200d👧')).toBe('🐟👨\u200d👩\u200d👧');
  });

  it('emoji 在第 12 字的邊界不會被切半', () => {
    const r = cleanName('一二三四五六七八九十十' + '🐟🐟');
    expect(r).toBe('一二三四五六七八九十十🐟');
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(r)).toBe(false);
  });

  it('組合 emoji 算一個字', () => {
    const family = '👨‍👩‍👧';
    expect(cleanName(family.repeat(3))).toBe(family.repeat(3));
  });

  it('疊滿組合符號的字有總長上限', () => {
    expect(cleanName('a' + '́'.repeat(5000) + 'b')).toBe('');
  });

  it('只有看不見字元的名字整隻丟掉', () => {
    expect(parseSave(JSON.stringify({ v: 1, fedDays: [], fish: [fish({ name: '​‮ ' })] }))).toBeNull();
  });

  it('重複 id 只留第一隻，超長 id 丟掉', () => {
    const save = parseSave(JSON.stringify({
      v: 1, fedDays: [],
      fish: [fish(), fish({ name: '假的' }), fish({ id: 'x'.repeat(65), name: '長 id' }), fish({ id: 'koi-2', name: '三花' })],
    }))!;
    expect(save.fish.map((f) => f.name)).toEqual(['小紅', '三花']);
  });

  it('餵食紀錄最多留 400 天，已通知名單只留池裡有的魚', () => {
    const days: string[] = [];
    const d = new Date(Date.UTC(2020, 0, 1));
    for (let i = 0; i < 3000; i++) { days.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
    const save = parseSave(JSON.stringify({ v: 1, fedDays: days, fish: [fish()], grownNotified: ['koi-1', 'ghost', 'x'.repeat(9999)] }))!;
    expect(save.fedDays).toHaveLength(400);
    expect(save.fedDays[399]).toBe(days[2999]);
    expect(save.grownNotified).toEqual(['koi-1']);
  });

  it('超過 64KB 的備份碼直接拒收，原本的池子不變', () => {
    const storage = memory();
    const store = createPondStore(storage);
    store.open();
    const before = storage.data.get(STORAGE_KEY);
    const huge = encode({ v: 1, fedDays: [], fish: [fish({ name: '大' })], pad: 'x'.repeat(70_000) });
    expect(store.importCode(huge)).toBe(false);
    expect(storage.data.get(STORAGE_KEY)).toBe(before);
  });

  it('正常的換機備份照樣能還原', () => {
    const a = createPondStore(memory());
    a.open();
    a.renameFish('koi-1', '阿紅');
    const b = createPondStore(memory());
    expect(b.importCode(a.exportCode())).toBe(true);
    expect(b.open().find((f) => f.id === 'koi-1')?.name).toBe('阿紅');
  });
});

describe('iOS 水聲', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('從 iOS 的 interrupted 狀態喚醒，不只 suspended', () => {
    const node = () => ({
      connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: '',
      frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
    });
    const made: { state: string; resume: ReturnType<typeof vi.fn> }[] = [];
    class FakeCtx {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn(() => Promise.resolve());
      close = vi.fn(() => Promise.resolve());
      createOscillator = node;
      createGain = node;
      constructor() { made.push(this); }
    }
    vi.stubGlobal('AudioContext', FakeCtx);
    const audio = createPondAudio();
    audio.setEnabled(true);
    expect(made).toHaveLength(1);
    expect(made[0].resume).not.toHaveBeenCalled();
    made[0].state = 'interrupted'; // 接完電話、鎖屏回來
    audio.playPlop();
    expect(made[0].resume).toHaveBeenCalledTimes(1);
    made[0].state = 'closed';
    audio.playPlop();
    expect(made[0].resume).toHaveBeenCalledTimes(1);
  });
});

describe('iOS 音訊工作階段', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stubCtx = () => {
    const node = () => ({
      connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: '',
      frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
    });
    const made: object[] = [];
    class FakeCtx {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn(() => Promise.resolve());
      close = vi.fn(() => Promise.resolve());
      createOscillator = node;
      createGain = node;
      constructor() { made.push(this); }
    }
    vi.stubGlobal('AudioContext', FakeCtx);
    return made;
  };

  it('開水聲設 playback、關掉還原 auto', () => {
    stubCtx();
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    const audio = createPondAudio();
    audio.setEnabled(true);
    expect(audioSession.type).toBe('playback');
    audio.setEnabled(false);
    expect(audioSession.type).toBe('auto');
  });

  it('開著水聲時 dispose 會還原 auto', () => {
    stubCtx();
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    const audio = createPondAudio();
    audio.setEnabled(true);
    audio.dispose();
    expect(audioSession.type).toBe('auto');
  });

  it('沒有 navigator.audioSession 時不拋錯、音訊照常建立', () => {
    const made = stubCtx();
    vi.stubGlobal('navigator', {});
    const audio = createPondAudio();
    expect(() => audio.setEnabled(true)).not.toThrow();
    expect(made).toHaveLength(1);
    expect(() => audio.setEnabled(false)).not.toThrow();
    expect(() => audio.dispose()).not.toThrow();
  });

  it('設定 type 拋錯時不影響水聲', () => {
    const made = stubCtx();
    const audioSession = {
      get type() { return 'auto'; },
      set type(_v: string) { throw new Error('denied'); },
    };
    vi.stubGlobal('navigator', { audioSession });
    const audio = createPondAudio();
    expect(() => audio.setEnabled(true)).not.toThrow();
    expect(made).toHaveLength(1);
    expect(() => audio.setEnabled(false)).not.toThrow();
  });
});
