/** 池塘明信片用的禪味短句，以及每日安靜問候與久別重逢的溫柔歡迎詞。 */
import type { Season } from './sky';
import type { PondEnv } from './weather';

export interface VerseContext {
  season: Season;
  env: PondEnv;
  darkness: number;
  hasNewborn?: boolean;
  hasNewAdult?: boolean;
  isReunion?: boolean;
  seed?: number;
}

export interface GreetingContext {
  hour: number;
  env: PondEnv;
  seed?: number;
}

const MILESTONE_NEWBORN = [
  '池添新影，願你今日也有小歡喜。',
  '一尾初生破靜水，慢日子裡自有驚喜。',
];

const MILESTONE_ADULT = [
  '不疾不徐，靜靜地也長大了。',
  '水闊任游，日子在不知不覺間豐滿起來。',
];

const MILESTONE_REUNION = [
  '久別無恙，你回來時水依然清。',
  '忙過一陣再來，魚兒仍記得你的指尖。',
];

const NIGHT_VERSES = [
  '夜深燈影落清池，煩憂暫寄水波裡。',
  '萬籟俱寂時，尚有一池光陪你。',
  '水映暖燈，今晚把心放輕一點。',
];

const RAIN_VERSES = [
  '細雨點波紋，魚藏深處聽清音。',
  '聽雨不急，萬事皆會隨波平。',
  '一池微雨聲，洗去半日塵勞。',
];

const SEASON_VERSES: Record<Season, readonly string[]> = {
  spring: [
    '春水初生，落花隨魚影慢行。',
    '花落無聲水面輕，一池春色不須爭。',
    '風暖水清，看魚不問世間事。',
  ],
  summer: [
    '夏木陰陰水微涼，靜聽游魚破清光。',
    '暑氣不到深水處，慢游即是好時光。',
    '半畝方塘一鑑開，天光雲影共徘徊。',
  ],
  autumn: [
    '一葉落知天下秋，紅鯉銜影過清流。',
    '秋水長天共一色，浮雲游魚兩無猜。',
    '風定花猶落，水清魚自閒。',
  ],
  winter: [
    '冬水寒猶清，緩游自生暖。',
    '歲暮風輕水如鏡，心安之處即溫潭。',
    '水色本無心，游魚自往來。',
  ],
};

/** 每日首次回到池塘時的安靜問候語（淡淡浮現後自動消失）。 */
const DAILY_GREETINGS = {
  morning: [
    '早安，水光剛醒，今日慢慢來。',
    '晨光落水，先喘口氣再出發。',
  ],
  day: [
    '忙裡偷半刻靜，看魚游兩圈。',
    '午間歇一會兒，水清魚自閒。',
  ],
  evening: [
    '日落風輕，把今天的累留在岸上。',
    '暮色微涼，魚影正悠然。',
  ],
  night: [
    '夜深了，這裡還有一池微光陪你。',
    '萬籟俱寂，安心歇一會兒吧。',
  ],
  rain: [
    '池面落著細雨，正好慢下來聽水。',
    '雨天不必趕路，看一會兒漣漪就好。',
  ],
} as const;

/** 隔三天以上再回來時的溫柔歡迎詞。 */
const REUNION_GREETINGS = [
  '久別無恙，你回來時水依然清。',
  '忙過一陣辛苦了，魚兒還在老地方等你。',
  '隔了幾日再相逢，池水如常，心安便好。',
] as const;

function pick(list: readonly string[], seed: number): string {
  const index = Math.abs(Math.floor(seed)) % list.length;
  return list[index];
}

export function pickPondVerse(ctx: VerseContext): string {
  const seed = ctx.seed ?? 0;
  if (ctx.hasNewborn) return pick(MILESTONE_NEWBORN, seed);
  if (ctx.hasNewAdult) return pick(MILESTONE_ADULT, seed);
  if (ctx.isReunion) return pick(MILESTONE_REUNION, seed);
  if (ctx.env.rain >= 0.15) return pick(RAIN_VERSES, seed);
  if (ctx.darkness >= 0.5) return pick(NIGHT_VERSES, seed);
  return pick(SEASON_VERSES[ctx.season], seed);
}

export function pickDailyGreeting(ctx: GreetingContext): string {
  const seed = ctx.seed ?? 0;
  if (ctx.env.rain >= 0.15) return pick(DAILY_GREETINGS.rain, seed);
  if (ctx.hour >= 5 && ctx.hour < 10) return pick(DAILY_GREETINGS.morning, seed);
  if (ctx.hour >= 10 && ctx.hour < 17) return pick(DAILY_GREETINGS.day, seed);
  if (ctx.hour >= 17 && ctx.hour < 20) return pick(DAILY_GREETINGS.evening, seed);
  return pick(DAILY_GREETINGS.night, seed);
}

export function pickReunionGreeting(seed = 0): string {
  return pick(REUNION_GREETINGS, seed);
}
