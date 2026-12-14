/**
 * 每位訪客自己的池子，只存在這台裝置的瀏覽器（localStorage）。
 * 存不了仍能玩，改名、匯入與餵食紀錄則只認確實寫回本機的版本。
 */
import {
  FRY_NAMES, GROW_DAYS, KOI_PROFILES, MAX_FISH,
  SPAWN_CHANCE, SPAWN_MIN_FEED_DAYS, SPAWN_WINDOW_DAYS,
} from './constants';
import { dayNumber } from './dates';
import type { FishRow, KoiPattern } from './fish';

export const STORAGE_KEY = 'palm-pond-v1';
const BACKUP_PREFIX = 'POND1:';
const MAX_NAME_LEN = 12;
/** 名字最多佔這麼多 UTF-16 單位：擋掉一個字疊上千個組合符號的亂碼名。 */
const MAX_NAME_UNITS = 48;
/** 切「一個字」用的分段器只建一次；不支援的環境退回 Array.from（code point）。 */
const SEGMENTER = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;
const PATTERNS: readonly KoiPattern[] = [
  'kohaku', 'sanke', 'showa', 'tancho', 'solid', 'asagi',
  'utsuri', 'shusui', 'bekko', 'kujaku',
];
/** 餵食日只留最近這麼多天（長大最多算 GROW_DAYS 天，生小魚看 7 天）。 */
const KEEP_FEED_DAYS = 400;
/** 魚的 id 上限（正常最長約 30 字，如 fry-2026-11-30-2147483646）。 */
const MAX_ID_LEN = 64;
/** 備份碼長度上限：滿池 12 隻魚加 400 天紀錄約 10KB，給足餘裕仍擋掉惡意的超大字串。 */
const MAX_CODE_LEN = 64 * 1024;

interface StoredFish {
  id: string;
  slug: string | null;
  name: string;
  pattern: KoiPattern;
  seed: number;
  bornOn: string | null;
}

export interface PondSave {
  v: 1;
  fish: StoredFish[];
  fedDays: string[];
  lastVisitDay?: string;
  grownNotified?: string[];
}

export interface PondStats {
  totalFedDays: number;
  recentFedDays: number;
  fedToday: boolean;
}

export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function browserStorage(): KeyValue {
  // 取用 localStorage 本身也可能拋錯。每次操作再取，權限恢復不用重整。
  return {
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
}

function freshSave(): PondSave {
  return {
    v: 1,
    fish: KOI_PROFILES.map((profile, index) => ({
      id: profile.id, slug: profile.id, name: profile.name, pattern: profile.pattern, seed: index + 1, bornOn: null,
    })),
    fedDays: [],
  };
}

const isDateKey = (value: unknown): value is string => typeof value === 'string' && dayNumber(value) !== null;

/** 控制字元與雙向文字覆寫字元：別人給的備份碼可能用它們讓名字顯示錯亂。 */
// eslint-disable-next-line no-control-regex -- 這裡就是要濾掉控制字元
const UNSAFE_NAME_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

/** 名字一律去掉看不見的字元、修剪空白、截到 MAX_NAME_LEN（改名與匯入走同一套規則）。 */
export function cleanName(name: string): string {
  const text = name.replace(UNSAFE_NAME_CHARS, '').trim();
  const parts = SEGMENTER
    ? Array.from(SEGMENTER.segment(text), (item) => item.segment)
    : Array.from(text);
  let out = '';
  let count = 0;
  for (const part of parts) {
    if (count >= MAX_NAME_LEN || out.length + part.length > MAX_NAME_UNITS) break;
    out += part;
    count++;
  }
  return out.trim();
}

function parseFish(value: unknown): StoredFish | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || row.id === '' || row.id.length > MAX_ID_LEN) return null;
  if (row.slug !== null && (typeof row.slug !== 'string' || row.slug.length > MAX_ID_LEN)) return null;
  if (typeof row.name !== 'string') return null;
  const name = cleanName(row.name);
  if (name === '') return null;
  if (typeof row.pattern !== 'string' || !PATTERNS.includes(row.pattern as KoiPattern)) return null;
  if (typeof row.seed !== 'number' || !Number.isInteger(row.seed)) return null;
  if (row.bornOn !== null && !isDateKey(row.bornOn)) return null;
  return {
    id: row.id, slug: row.slug, name, pattern: row.pattern as KoiPattern, seed: row.seed, bornOn: row.bornOn,
  };
}

export function parseSave(text: string | null, strict = false): PondSave | null {
  if (!text) return null;
  try {
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== 'object') return null;
    const record = data as Record<string, unknown>;
    if (record.v !== 1 || !Array.isArray(record.fish) || !Array.isArray(record.fedDays)) return null;
    const seen = new Set<string>();
    const fish: StoredFish[] = [];
    for (const item of record.fish) {
      const row = parseFish(item);
      // 同一個 id 只留第一隻，避免畫面與名冊錯亂。
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      fish.push(row);
      if (fish.length >= MAX_FISH) break;
    }
    if (fish.length === 0) return null;
    const fedDays = [...new Set(record.fedDays.filter(isDateKey))].sort().slice(-KEEP_FEED_DAYS);
    const save: PondSave = { v: 1, fish, fedDays };
    if (isDateKey(record.lastVisitDay)) save.lastVisitDay = record.lastVisitDay;
    if (Array.isArray(record.grownNotified)) {
      save.grownNotified = [...new Set(record.grownNotified.filter((id): id is string => typeof id === 'string' && seen.has(id)))];
    }
    // 舊版寬鬆解析用於檢視。寫回或匯入前，不得默默剔除任何一筆資料。
    if (strict) {
      if (fish.length !== record.fish.length || fedDays.length !== record.fedDays.length) return null;
      if (fish.some((row, i) => row.name !== (record.fish as StoredFish[])[i].name)) return null;
      if ('lastVisitDay' in record && !save.lastVisitDay) return null;
      if ('grownNotified' in record && (!Array.isArray(record.grownNotified)
        || record.grownNotified.length !== save.grownNotified?.length)) return null;
    }
    return save;
  } catch {
    return null;
  }
}

function toRows(save: PondSave): FishRow[] {
  return save.fish.map((fish) => ({
    ...fish,
    grownDays: fish.bornOn === null
      ? GROW_DAYS
      : Math.min(GROW_DAYS, save.fedDays.filter((day) => day >= fish.bornOn!).length),
  }));
}

function nextFryName(save: PondSave): string {
  const used = new Set(save.fish.map((fish) => fish.name));
  const free = FRY_NAMES.find((name) => !used.has(name));
  if (free) return free;
  for (let n = 2; ; n++) {
    const name = `${FRY_NAMES[0]}${n}`;
    if (!used.has(name)) return name;
  }
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeUtf8Base64(encoded: string): string {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** 照規則決定今天要不要生小魚；要的話回新魚，不改 save。 */
export function maybeSpawn(save: PondSave, today: string, rng: () => number): StoredFish | null {
  const todayNum = dayNumber(today);
  if (todayNum === null || save.fish.length >= MAX_FISH) return null;
  const inWindow = (key: string | null) => {
    const n = key === null ? null : dayNumber(key);
    return n !== null && n > todayNum - SPAWN_WINDOW_DAYS && n <= todayNum;
  };
  if (save.fedDays.filter(inWindow).length < SPAWN_MIN_FEED_DAYS) return null;
  if (save.fish.some((fish) => inWindow(fish.bornOn))) return null;
  if (rng() >= SPAWN_CHANCE) return null;
  const seed = Math.floor(rng() * 2147483647);
  return {
    id: `fry-${today}-${seed}`,
    slug: null,
    name: nextFryName(save),
    pattern: PATTERNS[Math.floor(rng() * PATTERNS.length)],
    seed,
    bornOn: today,
  };
}

export type StorageIssue = 'protected' | 'unavailable' | 'write' | 'changed';
export interface PondStore {
  issue(): StorageIssue | null;
  /** 只重試原本那一餐，不重新抽籤；跨日或池子變更就放棄。 */
  retryFeed(today: string): string | null;
  open(): FishRow[];
  /** 記今天餵過；一天只算一次。回新生小魚的 id，沒生回 null。 */
  feed(today: string, rng: () => number): string | null;
  /** 讀取累計與近 7 天餵食統計，供池塘小抄顯示。 */
  stats(today: string): PondStats;
  /** 幫指定魚改名；空字串會忽略並回傳 false。 */
  renameFish(id: string, name: string): boolean;
  /** 檢查距離上次開啟隔了幾天，並更新本次來訪日（回傳 gapDays：0 表示首次或同日再訪）。 */
  recordVisit(today: string): number;
  /** 找出剛滿 GROW_DAYS 且尚未通知過的小魚名字並記錄，避免重複跳通知。 */
  consumeNewlyGrown(): string[];
  /** 匯出純文字換機備份碼（不需帳號、不連網）。 */
  exportCode(): string;
  /** 匯入換機備份碼，格式正確才覆蓋存檔。 */
  importCode(code: string, confirmReplace?: () => boolean): boolean;
}

export function createPondStore(storage: KeyValue = browserStorage()): PondStore {
  let issue: StorageIssue | null = null;
  let snapshot: string | null = null;
  let pending: { before: string | null; today: string; data: PondSave; fry: string | null } | null = null;
  const load = (): PondSave => {
    issue = null;
    try {
      snapshot = storage.getItem(STORAGE_KEY);
      if (snapshot === null) return freshSave();
      const data = parseSave(snapshot, true);
      if (data) return data;
      issue = 'protected';
    } catch {
      issue = 'unavailable';
    }
    return freshSave(); // 僅供畫面使用，不得寫回
  };
  const save = (data: PondSave): boolean => {
    if (issue) return false;
    try {
      const raw = JSON.stringify(data);
      storage.setItem(STORAGE_KEY, raw);
      if (storage.getItem(STORAGE_KEY) !== raw) {
        issue = 'changed';
        return false;
      }
      pending = null;
      return true;
    } catch {
      issue = 'write';
      return false;
    }
  };
  const retryFeed = (today: string) => {
    const retry = pending;
    pending = null;
    if (!retry || retry.today !== today) return null;
    load();
    if (issue) return null;
    if (snapshot !== retry.before) {
      issue = 'changed';
      return null;
    }
    return save(retry.data) ? retry.fry : null;
  };
  return {
    issue: () => issue,
    retryFeed,
    open() {
      return toRows(load());
    },
    feed(today, rng) {
      if (pending?.today === today) return retryFeed(today);
      pending = null;
      const data = load();
      if (issue || dayNumber(today) === null || data.fedDays.includes(today)) return null;
      const fedDays = [...data.fedDays, today].sort().slice(-KEEP_FEED_DAYS);
      const withDay: PondSave = { ...data, fedDays };
      const fry = maybeSpawn(withDay, today, rng);
      const next = fry ? { ...withDay, fish: [...withDay.fish, fry] } : withDay;
      if (save(next)) return fry?.id ?? null;
      if (issue === 'write') pending = { before: snapshot, today, data: next, fry: fry?.id ?? null };
      return null;
    },
    stats(today) {
      const data = load();
      const todayNum = dayNumber(today);
      const recentFedDays = todayNum === null
        ? 0
        : data.fedDays.filter((key) => {
          const n = dayNumber(key);
          return n !== null && n > todayNum - SPAWN_WINDOW_DAYS && n <= todayNum;
        }).length;
      return {
        totalFedDays: data.fedDays.length,
        recentFedDays,
        fedToday: data.fedDays.includes(today),
      };
    },
    renameFish(id, name) {
      const cleaned = cleanName(name);
      if (!cleaned) return false;
      const data = load();
      let changed = false;
      const fish = data.fish.map((item) => {
        if (item.id !== id) return item;
        changed = true;
        return { ...item, name: cleaned };
      });
      if (!changed) return false;
      return save({ ...data, fish });
    },
    recordVisit(today) {
      const todayNum = dayNumber(today);
      if (todayNum === null) return 0;
      const data = load();
      const prevKey = data.lastVisitDay ?? data.fedDays[data.fedDays.length - 1];
      const prevNum = prevKey ? dayNumber(prevKey) : null;
      const gap = prevNum !== null && todayNum > prevNum ? todayNum - prevNum : 0;
      if (data.lastVisitDay !== today) {
        save({ ...data, lastVisitDay: today });
      }
      return gap;
    },
    consumeNewlyGrown() {
      const data = load();
      const rows = toRows(data);
      const notified = new Set(data.grownNotified ?? []);
      const newlyGrown = rows.filter((row) => row.bornOn !== null && row.grownDays >= GROW_DAYS && !notified.has(row.id));
      if (newlyGrown.length === 0) return [];
      for (const row of newlyGrown) notified.add(row.id);
      if (!save({ ...data, grownNotified: [...notified] })) return [];
      return newlyGrown.map((row) => row.name);
    },
    exportCode() {
      const data = load();
      if (issue) return '';
      return `${BACKUP_PREFIX}${encodeUtf8Base64(JSON.stringify(data))}`;
    },
    importCode(code, confirmReplace) {
      const existing = load();
      if (issue) return false;
      const trimmed = code.trim();
      if (!trimmed || trimmed.length > MAX_CODE_LEN) return false;
      try {
        const raw = trimmed.startsWith(BACKUP_PREFIX)
          ? decodeUtf8Base64(trimmed.slice(BACKUP_PREFIX.length))
          : trimmed;
        const parsed = parseSave(raw, true);
        if (!parsed) return false;
        // 單純看過預設池不需要多按一次。命名、養成、餵食紀錄才算已建立的池。
        const same = (a: PondSave, b: PondSave) => JSON.stringify([a.fish, a.fedDays, a.grownNotified ?? []])
          === JSON.stringify([b.fish, b.fedDays, b.grownNotified ?? []]);
        if (confirmReplace && !same(existing, freshSave()) && !same(existing, parsed)) {
          if (!confirmReplace()) return false;
          if (storage.getItem(STORAGE_KEY) !== snapshot) {
            issue = 'changed';
            return false;
          }
        }
        return save(parsed);
      } catch {
        return false;
      }
    },
  };
}
