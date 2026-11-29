/** 存檔裡的魚 → 畫面用的 KoiProfile；每天出門的魚；成長階段與個性描寫。 */
import { AWAY_MIN_FISH, FRY_START, GROW_DAYS, KOI_PROFILES, type KoiPattern, type KoiProfile } from './constants';
import { dayNumber } from './dates';
import { mulberry32 } from './engine';

export type { KoiPattern };

export interface FishRow {
  id: string;
  /** 一開始的 8 隻是 'koi-1'…；小魚是 null。 */
  slug: string | null;
  name: string;
  pattern: KoiPattern;
  seed: number;
  /** 小魚出生日 YYYY-MM-DD；一開始的魚是 null。 */
  bornOn: string | null;
  /** 長大了幾天（0..GROW_DAYS）。 */
  grownDays: number;
}

export interface GrowthStageInfo {
  stage: 'founder' | 'fry' | 'juvenile' | 'subadult' | 'adult';
  label: string;
  grownDays: number;
  totalDays: number;
}

const FOUNDER_BY_SLUG = new Map(KOI_PROFILES.map((profile) => [profile.id, profile]));
const PALE = ['#f4f1ea', '#f6f2ea', '#ece7dc', '#f1e5cf'] as const;
const RED = ['#c93624', '#d94a2f', '#b92f2a', '#df653c'] as const;
const DARK = ['#202126', '#343238', '#17282a', '#41342d'] as const;
const GOLD = ['#d99a20', '#e6b83d', '#e3c56b', '#c8812b'] as const;
const BLUE = ['#8faabd', '#a8bbc7', '#7898ad', '#b1c6cc'] as const;
const INDIGO = ['#305372', '#3d6385', '#274561'] as const;
const CORAL = ['#df6a42', '#e57c4b', '#d45435'] as const;

const PATTERN_LABELS: Record<KoiPattern, string> = {
  kohaku: '紅白',
  sanke: '大正三色',
  showa: '昭和三色',
  tancho: '丹頂',
  solid: '單色',
  asagi: '淺黃',
  utsuri: '寫鯉',
  shusui: '秋翠',
  bekko: '別甲',
  kujaku: '孔雀',
};

const range = (rng: () => number, min: number, max: number): number => min + rng() * (max - min);
const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)];

export function patternLabel(pattern: KoiPattern): string {
  return PATTERN_LABELS[pattern];
}

function fryColours(pattern: KoiPattern, rng: () => number): Pick<KoiProfile, 'body' | 'patches'> {
  const pale = pick(PALE, rng);
  const red = pick(RED, rng);
  const dark = pick(DARK, rng);
  const gold = pick(GOLD, rng);
  const blue = pick(BLUE, rng);
  if (pattern === 'kohaku') return { body: pale, patches: [red, pick(RED, rng)] };
  if (pattern === 'sanke') return { body: pale, patches: [red, dark] };
  if (pattern === 'showa') return { body: dark, patches: [red, pale] };
  if (pattern === 'tancho') return { body: pale, patches: [red] };
  if (pattern === 'asagi') return { body: pale, patches: [blue, red] };
  if (pattern === 'utsuri') return { body: dark, patches: [pick([pale, gold, red], rng)] };
  if (pattern === 'shusui') return { body: '#dce7ef', patches: [pick(INDIGO, rng), pick(CORAL, rng)] };
  if (pattern === 'bekko') return { body: pick([pale, gold], rng), patches: [dark] };
  if (pattern === 'kujaku') return { body: '#eef0f2', patches: [pick(CORAL, rng), gold] };
  return { body: pick([gold, pale, dark, blue], rng), patches: [pick([pale, gold, blue], rng)] };
}

export function profilesFromRows(rows: readonly FishRow[]): KoiProfile[] {
  return rows.map((row) => {
    const founder = row.slug ? FOUNDER_BY_SLUG.get(row.slug) : undefined;
    if (founder) return { ...founder, id: row.id, name: row.name, markSeed: founder.id };

    const rng = mulberry32(row.seed);
    const adultSize = range(rng, 0.1, 0.175);
    const speed = range(rng, 0.03, 0.08);
    const boldness = rng();
    const appetite = rng();
    const colours = fryColours(row.pattern, rng);
    const grown = Math.min(GROW_DAYS, Math.max(0, row.grownDays));
    const growth = FRY_START + (1 - FRY_START) * grown / GROW_DAYS;
    return {
      id: row.id,
      name: row.name,
      pattern: row.pattern,
      size: adultSize * growth,
      speed,
      boldness,
      appetite,
      markSeed: row.seed,
      ...colours,
    };
  });
}

export function growthStage(row: FishRow): GrowthStageInfo {
  if (row.bornOn === null) {
    return { stage: 'founder', label: '池裡老夥伴', grownDays: GROW_DAYS, totalDays: GROW_DAYS };
  }
  const days = Math.min(GROW_DAYS, Math.max(0, row.grownDays));
  if (days >= GROW_DAYS) {
    return { stage: 'adult', label: '已長成大魚', grownDays: days, totalDays: GROW_DAYS };
  }
  if (days >= Math.ceil(GROW_DAYS * 0.7)) {
    return { stage: 'subadult', label: `快長大了（${days}/${GROW_DAYS}天）`, grownDays: days, totalDays: GROW_DAYS };
  }
  if (days >= Math.ceil(GROW_DAYS * 0.3)) {
    return { stage: 'juvenile', label: `半大魚（${days}/${GROW_DAYS}天）`, grownDays: days, totalDays: GROW_DAYS };
  }
  return { stage: 'fry', label: `小魚苗（${days}/${GROW_DAYS}天）`, grownDays: days, totalDays: GROW_DAYS };
}

/** 把魚的膽量、食量、游速翻譯成親切的白話個性註解。 */
export function personalityNote(profile: KoiProfile): string {
  const { boldness, appetite, speed } = profile;
  if (boldness >= 0.75 && appetite >= 0.65) return '愛搶頭香的貪吃鬼';
  if (boldness >= 0.7) return '膽大親人、喜歡湊近指尖';
  if (appetite >= 0.8) return '胃口很好、見料必衝';
  if (boldness <= 0.25 && speed >= 0.06) return '害羞但游得飛快';
  if (boldness <= 0.3) return '文靜慢熟、偏愛深水處';
  if (speed <= 0.042) return '慢悠悠的散步派';
  if (speed >= 0.068) return '活潑好動、滿池巡邏';
  if (appetite <= 0.3) return '小鳥胃、吃幾口就滿足';
  return '隨性自在、不急不徐';
}

/** 每天有 1–2 隻魚出門、隔天回來；魚不多時大家都在家。protectedIds 內的魚（例如剛出生的小魚）當天不出門。 */
export function awayToday(
  ids: readonly string[],
  dateKey: string,
  protectedIds?: ReadonlySet<string>,
): string[] {
  const fish = [...new Set(ids)].sort();
  if (fish.length <= AWAY_MIN_FISH) return [];
  const candidates = protectedIds && protectedIds.size > 0
    ? fish.filter((id) => !protectedIds.has(id))
    : fish;
  if (candidates.length === 0) return [];
  const day = dayNumber(dateKey);
  if (day === null) return [];
  const start = ((day % candidates.length) + candidates.length) % candidates.length;
  const count = Math.min(candidates.length, 1 + Math.abs(day % 2));
  return Array.from({ length: count }, (_, offset) => candidates[(start + offset) % candidates.length]);
}
