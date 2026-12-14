/** 池子主畫面。玩法在 engine.ts，存檔在 store.ts，天氣在 weather.ts，天色季節在 sky.ts。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import {
  createAmbientMotes, stepAmbientMotes, TRAIL_LIFETIME_MS,
  type AmbientMote, type WaterTrail,
} from './ambient';
import {
  KOI_PROFILES, LANTERN_COLORS, LANTERN_COUNT, NEWBORN_NOTICE_MS, NIGHT_MAX_ALPHA, NIGHT_RGB,
  POINTER_FAST, REFLECTION_X_MAX, REFLECTION_X_MIN, REFLECTION_Y_MAX, REFLECTION_Y_MIN,
  SITE_TITLE, SKY_REFRESH_MS, TOSS_COOLDOWN_MS, WATER_BOUNDS, ZOOM_ANIM_MS, ZOOM_BUTTON,
  ZOOM_WHEEL_STEP, type KoiProfile,
} from './constants';
import { localDateKey } from './dates';
import { createKoiRenderer, type Reflection, type Ripple } from './draw';
import {
  addFish, initLake, scatter, setPointer, step, welcomeToCenter,
  type Fish, type LakeState,
} from './engine';
import { paintGarden } from './garden';
import { pickPondVerse } from './poems';
import PondStatus from './PondStatus';
import { exportPondPostcard } from './postcard';
import { readRoster, visibleProfiles, type PondRoster } from './roster';
import { darkness, rainRipplesDue, seasonOf, type Season } from './sky';
import { createPondAudio, type PondAudio } from './sound';
import { cleanName, createPondStore, type PondStore, type StorageIssue } from './store';
import { visitOpening, type GreetingBanner } from './visit';
import { weatherAt, weatherLabel, type PondEnv } from './weather';
import {
  centerOn, clampView, IDENTITY, panView, pinchView, viewTransform, zoomAt,
  type Pinch, type View,
} from './zoom';
import pondAutumn from '../assets/koi-lake.webp';
import pondSpring from '../assets/koi-lake-spring.webp';
import pondSummer from '../assets/koi-lake-summer.webp';
import waterSilk from '../assets/silk.svg';
import pondWinter from '../assets/koi-lake-winter.webp';
import './pond.css';

interface Props {
  store?: PondStore;
  now?: () => Date;
}

/** 四季底圖構圖相同（WATER_BOUNDS 共用）。 */
const SEASON_BACKGROUNDS: Record<Season, string> = {
  spring: pondSpring,
  summer: pondSummer,
  autumn: pondAutumn,
  winter: pondWinter,
};

const SEASON_LABELS: Record<Season, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
};

const frac = (value: number) => value - Math.floor(value);

/** 夜裡水面上的燈籠倒影，位置固定。 */
const LANTERNS: Reflection[] = Array.from({ length: LANTERN_COUNT }, (_, index) => {
  const seq = index + 1;
  return {
    x: REFLECTION_X_MIN + (REFLECTION_X_MAX - REFLECTION_X_MIN) * frac(seq * 0.6180339887 + 0.137),
    y: REFLECTION_Y_MIN + (REFLECTION_Y_MAX - REFLECTION_Y_MIN) * frac(seq * 0.7548776662 + 0.291),
    color: LANTERN_COLORS[index % LANTERN_COLORS.length],
    phase: frac(seq * 0.5698402909) * Math.PI * 2,
  };
});

const HINT_KEY = 'palm-pond-hinted';
const NAME_SHOW_MS = 2000;
const RIPPLE_MS = 900;
const POINTER_IDLE_MS = 150;
const TRAIL_INTERVAL_MS = 48;
const DAILY_GREETING_MS = 4600;
const REUNION_GREETING_MS = 6000;
const MAX_DPR = 2;
const DRAG_THRESHOLD_PX = 8;
const defaultNow = () => new Date();

interface NameTag { id: string; name: string; x: number; y: number; key: number }
interface PointerSample { clientX: number; clientY: number; at: number }
interface TapCandidate {
  pointerId: number;
  clientX: number;
  clientY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  hasBox: boolean;
  moved: boolean;
}
interface PanGesture {
  pointerId: number;
  start: View;
  startX: number;
  startY: number;
  active: boolean;
}
function reducedMotion(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function readHinted(): boolean {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHinted() {
  try {
    window.localStorage.setItem(HINT_KEY, '1');
  } catch {
    /* 存不了就算了，下次再提示一次 */
  }
}

function canvasPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  const hasBox = rect.width > 0 && rect.height > 0;
  return {
    rect,
    hasBox,
    x: hasBox ? (event.clientX - rect.left) / rect.width : 0.5,
    y: hasBox ? (event.clientY - rect.top) / rect.height : 0.5,
  };
}

function hitsFish(fish: Fish, profile: KoiProfile, x: number, y: number, w: number, h: number): boolean {
  const length = profile.size * w * (0.88 + fish.z * 0.12);
  const angle = Math.atan2(Math.sin(fish.heading) * h, Math.cos(fish.heading) * w);
  const headX = fish.x * w;
  const headY = fish.y * h;
  const tailX = headX - Math.cos(angle) * length * 0.8;
  const tailY = headY - Math.sin(angle) * length * 0.8;
  const px = x * w;
  const py = y * h;
  const dx = tailX - headX;
  const dy = tailY - headY;
  const segmentLengthSquared = dx * dx + dy * dy;
  const along = segmentLengthSquared > 0
    ? Math.max(0, Math.min(1, ((px - headX) * dx + (py - headY) * dy) / segmentLengthSquared))
    : 0;
  const nearestX = headX + dx * along;
  const nearestY = headY + dy * along;
  return Math.hypot(px - nearestX, py - nearestY) <= Math.max(12, length * 0.2);
}

export default function Pond({ store: givenStore, now = defaultNow }: Props) {
  // 用 useState 惰性初始化保住同一個 store，讓首次來訪的計算不必在 render 中讀 ref。
  const [pondStore] = useState<PondStore>(() => givenStore ?? createPondStore());
  const storeRef = useRef<PondStore | null>(pondStore);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<LakeState | null>(null);
  const profilesRef = useRef<readonly KoiProfile[]>(KOI_PROFILES);
  const rendererRef = useRef<ReturnType<typeof createKoiRenderer> | null>(null);
  const audioRef = useRef<PondAudio | null>(null);
  const ripplesRef = useRef<Ripple[]>([]);
  const trailsRef = useRef<WaterTrail[]>([]);
  const ambientRef = useRef<AmbientMote[]>([]);
  const lastTrailAtRef = useRef(0);
  const pointerSampleRef = useRef<PointerSample | null>(null);
  const lastTossRef = useRef(-Infinity);
  const lastFrameTsRef = useRef<number | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const silkRef = useRef<HTMLImageElement | null>(null);
  const nameKey = useRef(0);
  const nameRef = useRef<HTMLSpanElement | null>(null);
  const gardenRef = useRef<HTMLCanvasElement | null>(null);
  const fedDayRef = useRef<string | null>(null);
  if (rendererRef.current === null) rendererRef.current = createKoiRenderer();
  if (audioRef.current === null) audioRef.current = createPondAudio();

  const [initialVisit] = useState(() => {
    const startDate = now();
    return visitOpening(pondStore.recordVisit(localDateKey(startDate)), startDate);
  });

  const [storageIssue, setStorageIssue] = useState<StorageIssue | null>(() => pondStore.issue());
  const retryTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);
  const reunionDaysRef = useRef(initialVisit.reunionDays);
  const milestoneRef = useRef({ newborn: false, newAdult: false });
  const envRef = useRef<PondEnv>({ windiness: 0, rain: 0 });
  const darknessRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => now().getTime());
  const [hinted, setHinted] = useState(readHinted);
  const [tag, setTag] = useState<NameTag | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<GreetingBanner | null>(initialVisit.banner);
  const [statusOpen, setStatusOpen] = useState(false);
  const [roster, setRoster] = useState<PondRoster | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [postcardBusy, setPostcardBusy] = useState(false);
  const shellRef = useRef<HTMLElement | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);
  const waterRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<View>(IDENTITY);
  const touchesRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<Pinch | null>(null);
  const tapRef = useRef<TapCandidate | null>(null);
  const panRef = useRef<PanGesture | null>(null);
  /** 這次手指接觸裡出現過雙指：整段都不撒飼料。 */
  const gestureRef = useRef(false);
  const [zoomed, setZoomed] = useState(false);


  const current = new Date(nowMs);
  const season = seasonOf(current);
  const dark = darkness(current);
  const env = weatherAt(current);
  const dateKey = localDateKey(current);
  const isNight = dark >= 0.4;

  const applyView = useCallback((view: View, animate: boolean) => {
    viewRef.current = view;
    const layer = zoomLayerRef.current;
    if (layer) {
      layer.style.transition = animate && !reducedMotion() ? `transform ${ZOOM_ANIM_MS}ms ease` : 'none';
      layer.style.transform = viewTransform(view);
    }
    setZoomed(view.s > 1.01);
  }, []);

  useEffect(() => {
    // 原畫、暮色、石燈與水紋只在換季／天色改變時合一次。魚和雨滴照原速畫。
    const bg = bgImgRef.current;
    const garden = gardenRef.current;
    const silk = silkRef.current;
    if (!bg || !garden || !silk) return;
    // complete 可能早於已排入佇列的 load 事件，兩張圖都到時也只合成一次。
    let painted = false;
    const paint = () => {
      if (painted || !bg.complete || !bg.naturalWidth || !silk.complete || !silk.naturalWidth) return;
      const ctx = garden.getContext('2d', { alpha: false });
      if (!ctx) return;
      paintGarden(ctx, bg, dark, silk);
      painted = true;
      garden.parentElement?.classList.add('is-painted');
    };
    paint();
    bg.addEventListener('load', paint);
    silk.addEventListener('load', paint);
    return () => {
      bg.removeEventListener('load', paint);
      silk.removeEventListener('load', paint);
      garden.parentElement?.classList.remove('is-painted');
    };
  }, [dark, season]);

  useEffect(() => {
    darknessRef.current = dark;
  }, [dark]);

  useEffect(() => {
    envRef.current = env;
    audioRef.current?.setRain(env.rain);
  }, [env]);

  useEffect(() => {
    ambientRef.current = createAmbientMotes(season, isNight ? 1 : 0, Math.random);
  }, [season, isNight]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.dispose();
  }, []);

  const lastDay = useRef(dateKey);
  const tick = useCallback(() => {
    const time = now();
    setNowMs(time.getTime());
    const day = localDateKey(time);
    if (lastDay.current !== day) {
      lastDay.current = day;
      const fresh = readRoster(pondStore, day, 0);
      setRoster(old => old && fresh);
      setTag(null);
      reunionDaysRef.current = 0;
      milestoneRef.current = { newborn: false, newAdult: false };
    }
  }, [now, pondStore]);

  useEffect(() => {
    const id = window.setInterval(tick, SKY_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [tick]);

  // 換日時重讀一次：出門的魚換人、小魚長大；久別重逢時讓魚群往池心迎接並漾起一圈水波。
  useEffect(() => {
    const store = storeRef.current;
    if (!store) return;
    const visible = visibleProfiles(store.open(), dateKey);
    profilesRef.current = visible;
    const lake = initLake(visible, Math.random);
    if (reunionDaysRef.current > 0) {
      stateRef.current = welcomeToCenter(lake, Math.random);
      const ripple = window.requestAnimationFrame(at => ripplesRef.current.push({ x: 0.5, y: 0.48, at }));
      return () => window.cancelAnimationFrame(ripple);
    } else {
      stateRef.current = lake;
    }
  }, [dateKey]);

  useEffect(() => {
    if (!greeting) return;
    const ms = greeting.reunion ? REUNION_GREETING_MS : DAILY_GREETING_MS;
    const id = window.setTimeout(() => setGreeting(null), ms);
    return () => window.clearTimeout(id);
  }, [greeting]);

  useEffect(() => {
    if (!tag) return;
    const id = window.setTimeout(() => setTag(null), NAME_SHOW_MS);
    return () => window.clearTimeout(id);
  }, [tag]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), NEWBORN_NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let w = canvas.clientWidth;
    let h = canvas.clientHeight;
    if (w === 0 && h === 0) {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
    }
    if (Math.abs(w - sizeRef.current.w) <= 0.5 && Math.abs(h - sizeRef.current.h) <= 0.5) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    sizeRef.current = { w, h };
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onResize = () => {
      resize();
      const shell = shellRef.current?.getBoundingClientRect();
      if (shell && shell.width > 0 && shell.height > 0 && viewRef.current.s > 1) {
        applyView(clampView(viewRef.current, shell.width, shell.height), false);
      }
    };
    resize();
    window.addEventListener('resize', onResize);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
    observer?.observe(canvas);
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }

    let raf = 0;
    let last = 0;
    const reduceMotion = reducedMotion();
    const speedScale = reduceMotion ? 0.5 : 1;
    const frame = (ts: number) => {
      lastFrameTsRef.current = ts;
      const dt = last ? (ts - last) * speedScale : 0;
      last = ts;
      const sample = pointerSampleRef.current;
      const state = stateRef.current;
      const held = state?.pointer;
      if (state && sample && held && held.speed > 0 && performance.now() - sample.at > POINTER_IDLE_MS) {
        stateRef.current = setPointer(state, { ...held, speed: 0 });
      }
      const previous = stateRef.current;
      if (previous && dt > 0) {
        const next = step(previous, profilesRef.current, dt, Math.random, { windiness: envRef.current.windiness });
        for (const event of next.events) {
          ripplesRef.current.push({ x: event.x, y: event.y, at: ts });
          audioRef.current?.playBite();
        }
        stateRef.current = next;
      }
      // 只在名牌浮現的兩秒間追蹤魚，不把動畫逐幀送進 React。
      const label = nameRef.current;
      if (label) {
        const tracked = stateRef.current?.fish.find(f => f.id === label.dataset.fish);
        if (tracked) {
          label.style.left = `${Math.max(.11, Math.min(.89, tracked.x)) * 100}%`;
          label.style.top = `${Math.max(.1, tracked.y) * 100}%`;
        }
      }
      const rain = envRef.current.rain;
      if (rain > 0 && dt > 0) {
        const drops = rainRipplesDue(rain, dt, Math.random, reduceMotion);
        for (let i = 0; i < drops; i++) {
          ripplesRef.current.push({ x: Math.random(), y: Math.random(), at: ts, small: true });
        }
      }
      stepAmbientMotes(ambientRef.current, dt, envRef.current.windiness, reduceMotion);
      ripplesRef.current = ripplesRef.current.filter((ripple) => ts - ripple.at < RIPPLE_MS);
      trailsRef.current = trailsRef.current.filter((trail) => ts - trail.at < TRAIL_LIFETIME_MS);
      const { w, h } = sizeRef.current;
      if (ctx && stateRef.current && rendererRef.current && w > 0 && h > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        rendererRef.current(
          ctx,
          stateRef.current,
          profilesRef.current,
          ripplesRef.current,
          w,
          h,
          ts,
          reduceMotion,
          RIPPLE_MS,
          {
            darkness: darknessRef.current,
            reflections: LANTERNS,
            trails: trailsRef.current,
            ambient: ambientRef.current,
          },
        );
      }
      raf = window.requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf || typeof window.requestAnimationFrame !== 'function') return;
      last = 0;
      raf = window.requestAnimationFrame(frame);
    };
    const stop = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        tick();
        start();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) start();
    return () => {
      stop();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
    };
  }, [resize, tick, applyView]);

  const reloadPondFromStore = (dayKey: string) => {
    const store = storeRef.current;
    if (!store) return;
    const visible = visibleProfiles(store.open(), dayKey);
    profilesRef.current = visible;
    stateRef.current = initLake(visible, Math.random);
    setRoster(readRoster(store, dayKey, reunionDaysRef.current));
  };

  const feedOnce = (retryDay?: string) => {
    const store = storeRef.current;
    const today = localDateKey(now());
    if (!store || fedDayRef.current === today || (retryDay && retryDay !== today)) return;
    window.clearTimeout(retryTimer.current);
    const newId = retryDay ? store.retryFeed(today) : store.feed(today, Math.random);
    const issue = store.issue();
    setStorageIssue(issue);
    if (issue) {
      if (!retryDay && issue === 'write') {
        retryTimer.current = window.setTimeout(() => feedOnce(today), 2500);
      }
      return;
    }
    if (retryDay && !store.stats(today).fedToday) return;
    const grownNames = store.consumeNewlyGrown();
    if (!store.issue()) fedDayRef.current = today;
    if (retryDay) setRoster(readRoster(store, today, reunionDaysRef.current));
    if (grownNames.length > 0) {
      milestoneRef.current.newAdult = true;
      setNotice(`${grownNames.join('、')}長成大魚了`);
    }
    if (!newId) return;
    const visible = visibleProfiles(store.open(), today);
    const baby = visible.find((profile) => profile.id === newId);
    profilesRef.current = visible;
    if (baby && stateRef.current) stateRef.current = addFish(stateRef.current, baby, Math.random);
    if (baby) {
      milestoneRef.current.newborn = true;
      setNotice(`池裡多了一隻小魚：${baby.name}`);
    }
  };

  const toggleStatus = () => {
    if (statusOpen) {
      setStatusOpen(false);
      return;
    }
    const store = storeRef.current;
    if (store) setRoster(readRoster(store, localDateKey(now()), reunionDaysRef.current));
    setStatusOpen(true);
  };

  const findFish = (id: string) => {
    const fish = stateRef.current?.fish.find(item => item.id === id);
    const profile = profilesRef.current.find(item => item.id === id);
    if (!fish || !profile) return;
    setStatusOpen(false);
    canvasRef.current?.focus({ preventScroll: true });
    if (viewRef.current.s > 1.01) applyView(IDENTITY, true);
    setTag({ id, name: profile.name, x: fish.x, y: fish.y, key: ++nameKey.current });
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    audioRef.current?.setEnabled(next);
    if (next) audioRef.current?.playPlop();
  };

  const renameFish = (id: string, name: string) => {
    const store = storeRef.current;
    if (!store) return false;
    const ok = store.renameFish(id, name);
    setStorageIssue(store.issue());
    if (!ok) return false;
    const cleaned = cleanName(name);
    profilesRef.current = profilesRef.current.map((p) => (p.id === id ? { ...p, name: cleaned } : p));
    setRoster(readRoster(store, localDateKey(now()), reunionDaysRef.current));
    return true;
  };

  const exportBackup = () => storeRef.current?.exportCode() ?? '';

  const importBackup = (code: string): boolean | null => {
    const store = storeRef.current;
    if (!store) return false;
    let cancelled = false;
    const ok = store.importCode(code, () => {
      cancelled = !window.confirm('還原會取代這台裝置上的魚、名字和餵食紀錄。確定要換成備份的池塘嗎？');
      return !cancelled;
    });
    if (cancelled) return null;
    setStorageIssue(store.issue());
    if (!ok) return false;
    window.clearTimeout(retryTimer.current);
    fedDayRef.current = null;
    milestoneRef.current = { newborn: false, newAdult: false };
    reunionDaysRef.current = 0;
    rendererRef.current = createKoiRenderer();
    setNotice(null);
    setTag(null);
    setGreeting(null);
    reloadPondFromStore(localDateKey(now()));
    return true;
  };

  const handlePostcard = async () => {
    const bgImg = bgImgRef.current;
    const pondCanvas = canvasRef.current;
    if (!bgImg || !pondCanvas || postcardBusy) return;
    setPostcardBusy(true);
    try {
      const nowDate = now();
      const dKey = localDateKey(nowDate);
      const dateLabel = dKey.replace(/-/g, '.');
      const verse = pickPondVerse({
        season,
        env,
        darkness: dark,
        hasNewborn: milestoneRef.current.newborn,
        hasNewAdult: milestoneRef.current.newAdult,
        isReunion: reunionDaysRef.current > 0,
        seed: nowDate.getDate() + nowDate.getHours(),
      });
      const result = await exportPondPostcard({
        bgImg,
        pondCanvas,
        silk: silkRef.current,
        darkness: dark,
        dateLabel,
        weatherText: `${SEASON_LABELS[season]}・${weatherLabel(env)}`,
        verse,
        filename: `半畝塘-${dKey}.png`,
      });
      if (result === 'downloaded') setNotice('明信片已存好');
      else if (result === 'failed') setNotice('這台瀏覽器暫時無法存圖');
    } finally {
      setPostcardBusy(false);
    }
  };

  const commitTap = (tap: TapCandidate) => {
    const state = stateRef.current;
    if (!state) return;
    const time = performance.now();
    if (tap.hasBox) {
      for (const fish of state.fish) {
        const profile = profilesRef.current.find((item) => item.id === fish.id);
        if (!profile || !hitsFish(fish, profile, tap.x, tap.y, tap.width, tap.height)) continue;
        nameKey.current += 1;
        setTag({ id: fish.id, name: profile.name, x: fish.x, y: fish.y, key: nameKey.current });
        return;
      }
    }
    if (time - lastTossRef.current < TOSS_COOLDOWN_MS) return;
    lastTossRef.current = time;
    stateRef.current = scatter(state, tap.x, tap.y, Math.random);
    ripplesRef.current.push({ x: tap.x, y: tap.y, at: lastFrameTsRef.current ?? time });
    audioRef.current?.playPlop();
    feedOnce();
    if (!hinted) {
      writeHinted();
      setHinted(true);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (statusOpen) {
      setStatusOpen(false);
      return;
    }
    if (gestureRef.current) return;
    const { rect, hasBox, x, y } = canvasPoint(event);
    const state = stateRef.current;
    if (!state) return;
    const time = performance.now();
    pointerSampleRef.current = { clientX: event.clientX, clientY: event.clientY, at: time };
    stateRef.current = setPointer(state, { x, y, speed: 0 });
    tapRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      x,
      y,
      width: rect.width,
      height: rect.height,
      hasBox,
      moved: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const state = stateRef.current;
    if (!state || gestureRef.current) return;
    if (tapRef.current && tapRef.current.pointerId === event.pointerId) {
      const dist = Math.hypot(event.clientX - tapRef.current.clientX, event.clientY - tapRef.current.clientY);
      if (dist > DRAG_THRESHOLD_PX) tapRef.current.moved = true;
    }
    if (panRef.current?.active) return;
    const { rect, x, y } = canvasPoint(event);
    const time = performance.now();
    const previous = pointerSampleRef.current;
    const elapsed = previous ? (time - previous.at) / 1000 : 0;
    const speed = previous && elapsed > 0 && rect.width > 0
      ? Math.hypot(event.clientX - previous.clientX, event.clientY - previous.clientY) / rect.width / elapsed
      : 0;
    pointerSampleRef.current = { clientX: event.clientX, clientY: event.clientY, at: time };
    stateRef.current = setPointer(state, { x, y, speed });
    if (speed > 0.02 && speed < POINTER_FAST && time - lastTrailAtRef.current >= TRAIL_INTERVAL_MS) {
      lastTrailAtRef.current = time;
      trailsRef.current.push({ x, y, at: lastFrameTsRef.current ?? time });
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const tap = tapRef.current;
    tapRef.current = null;
    clearPointer();
    if (tap && tap.pointerId === event.pointerId && !tap.moved && !gestureRef.current) {
      commitTap(tap);
    }
  };

  const clearPointer = () => {
    pointerSampleRef.current = null;
    if (stateRef.current) stateRef.current = setPointer(stateRef.current, null);
  };

  const onPointerCancelOrLeave = () => {
    tapRef.current = null;
    clearPointer();
  };

  const shellPoint = (clientX: number, clientY: number) => {
    const rect = shellRef.current?.getBoundingClientRect();
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0), w: rect?.width ?? 0, h: rect?.height ?? 0 };
  };

  const pinchStart = () => {
    const [a, b] = [...touchesRef.current.values()];
    pinchRef.current = {
      start: viewRef.current,
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  };

  const onShellPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const point = shellPoint(event.clientX, event.clientY);
    if (event.pointerType === 'touch') {
      touchesRef.current.set(event.pointerId, { x: point.x, y: point.y });
      if (touchesRef.current.size === 2) {
        gestureRef.current = true;
        tapRef.current = null;
        panRef.current = null;
        clearPointer();
        pinchStart();
        return;
      }
    }
    if (viewRef.current.s > 1.01 && (event.pointerType === 'touch' || event.button === 0)) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, .pp-status')) return;
      panRef.current = {
        pointerId: event.pointerId,
        start: viewRef.current,
        startX: point.x,
        startY: point.y,
        active: false,
      };
    }
  };

  const onShellPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const point = shellPoint(event.clientX, event.clientY);
    if (touchesRef.current.has(event.pointerId)) {
      touchesRef.current.set(event.pointerId, { x: point.x, y: point.y });
      const pinch = pinchRef.current;
      if (pinch && touchesRef.current.size === 2) {
        const [a, b] = [...touchesRef.current.values()];
        applyView(pinchView(pinch, Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2, point.w, point.h), false);
        return;
      }
    }
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId && !gestureRef.current) {
      const dx = point.x - pan.startX;
      const dy = point.y - pan.startY;
      if (!pan.active && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        pan.active = true;
        if (tapRef.current) tapRef.current.moved = true;
        clearPointer();
      }
      if (pan.active && point.w > 0 && point.h > 0) {
        applyView(panView(pan.start, dx, dy, point.w, point.h), false);
      }
    }
  };

  const onShellPointerEnd = (event: ReactPointerEvent<HTMLElement>) => {
    if (panRef.current?.pointerId === event.pointerId) panRef.current = null;
    if (!touchesRef.current.delete(event.pointerId)) return;
    if (touchesRef.current.size === 2) pinchStart();
    else pinchRef.current = null;
    if (touchesRef.current.size === 0) gestureRef.current = false;
  };

  const onWheel = (event: ReactWheelEvent<HTMLElement>) => {
    const point = shellPoint(event.clientX, event.clientY);
    if (point.w <= 0) return;
    const s = viewRef.current.s * Math.exp(-event.deltaY * ZOOM_WHEEL_STEP);
    applyView(zoomAt(viewRef.current, s, point.x, point.y, point.w, point.h), false);
  };

  const toggleZoom = () => {
    const shell = shellRef.current?.getBoundingClientRect();
    const waterBox = waterRef.current?.getBoundingClientRect();
    if (!shell || !waterBox || shell.width <= 0) return;
    if (viewRef.current.s > 1.01) {
      applyView(IDENTITY, true);
      return;
    }
    const { s, tx, ty } = viewRef.current;
    const cx = (waterBox.left + waterBox.width / 2 - shell.left - tx) / s;
    const cy = (waterBox.top + waterBox.height / 2 - shell.top - ty) / s;
    applyView(centerOn(cx, cy, ZOOM_BUTTON, shell.width, shell.height), true);
  };

  const water = {
    left: `${WATER_BOUNDS.left}%`, top: `${WATER_BOUNDS.top}%`,
    width: `${WATER_BOUNDS.width}%`, height: `${WATER_BOUNDS.height}%`,
  };

  const verse = pickPondVerse({ season, env, darkness: dark, seed: current.getDate() + current.getHours() });
  return (
    <div className={`pp-scroll${isNight ? ' is-night' : ''}`}>
    <div className="pp-margin" aria-hidden="true">
      <div className="pp-verse">{verse.replace('。', '').split('，').map(line => <span key={line}>{line}</span>)}</div>
      <span className="pp-date">{SEASON_LABELS[season]}・{weatherLabel(env)}</span>
    </div>
    <main ref={shellRef} className={`pp-shell${zoomed ? ' is-zoomed' : ''}`}
      onPointerDownCapture={onShellPointerDown} onPointerMoveCapture={onShellPointerMove}
      onPointerUpCapture={onShellPointerEnd} onPointerCancelCapture={onShellPointerEnd} onWheel={onWheel}>
      <div ref={zoomLayerRef} className="pp-zoom">
        <div className="pp-scene">
          <img ref={bgImgRef} className="pp-bg" src={SEASON_BACKGROUNDS[season]} alt="" draggable={false} />
          <div className="pp-night" aria-hidden="true"
            style={{ background: `rgba(${NIGHT_RGB}, 1)`, opacity: dark * NIGHT_MAX_ALPHA }} />
          <img ref={silkRef} src={waterSilk} alt="" hidden />
          <canvas ref={gardenRef} width={941} height={1672} className="pp-garden" aria-hidden="true" />
          <div ref={waterRef} className="pp-water" style={water}>
            <canvas role="button" tabIndex={0} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              if (event.repeat) return;
              if (statusOpen) { setStatusOpen(false); return; }
              commitTap({ pointerId: 0, clientX: 0, clientY: 0, x: 0.5, y: 0.5,
                width: 0, height: 0, hasBox: false, moved: false });
            }} ref={canvasRef} className="pp-canvas" aria-label="池面，點一下撒飼料"
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancelOrLeave} onPointerLeave={onPointerCancelOrLeave} />
            {tag && (
              <span key={tag.key} ref={nameRef} data-fish={tag.id} className="pp-name" role="status"
                style={{ left: `${tag.x * 100}%`, top: `${tag.y * 100}%` }}>{tag.name}</span>
            )}
          </div>
        </div>
      </div>
      <button type="button" className="pp-zoom-button" aria-label={zoomed ? '縮回全景' : '放大'}
        aria-pressed={zoomed} onClick={toggleZoom}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5 21 21M7.5 10.5h6" />
          {!zoomed && <path d="M10.5 7.5v6" />}
        </svg>
      </button>
      <h1 className="pp-title">
        <button type="button" className="pp-title-button" aria-expanded={statusOpen}
          aria-controls="pp-pond-status" onClick={toggleStatus}>
          {SITE_TITLE}
          <svg viewBox="0 0 28 28" aria-hidden="true" className="pp-seal">
            <path fill="currentColor" d="M1.8 2 26 1.5l.4 24.2-24.7.5z"/>
            <path d="M4 4.5 23.8 4 24 23.7l-20 .3zM6.5 18.5c3 0 5.3-1.2 7.4-3.6q3.5 4.2 7.5 3.6M6.5 21q3.5.4 7.4-2.3 4 2.7 7.6 2.3M9 14Q13 6 18 8c1 .5.8 3.5-3 4.4l-5 1.2-3-3.7.1 5.1Z" fill="none" stroke="#f9efdb" strokeWidth="1.2" />
            <circle cx="16.9" cy="9.5" r=".8" fill="#f9efdb"/>
          </svg>
        </button>
      </h1>
      {storageIssue && <p className="pp-storage" role="alert">{
        storageIssue === 'protected' ? '看不懂這份存檔，原紀錄已保留。暫時只開放試玩。'
        : storageIssue === 'changed' ? '池塘紀錄有變動，請重新整理。'
        : '這次沒能存下來，請先別關掉池塘。'
      }</p>}
      {statusOpen && roster && (
        <PondStatus
          meta={`${SEASON_LABELS[season]}・${weatherLabel(env)}`}
          roster={roster}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          postcardBusy={postcardBusy}
          onPostcard={handlePostcard}
          onFind={findFish}
          onRename={renameFish}
          exportCode={exportBackup}
          importCode={importBackup}
          issue={pondStore.issue}
        />
      )}
      {greeting && !notice && (
        <div className={`pp-greeting${greeting.reunion ? ' is-reunion' : ''}`} role="status">
          {greeting.sub && <span className="pp-greeting-sub">{greeting.sub}</span>}
          <p className="pp-greeting-text">{greeting.text}</p>
        </div>
      )}
      {notice && <p className="pp-notice" role="status">{notice}</p>}
      {!storageIssue && !hinted && <p className="pp-hint">點水面撒一點飼料</p>}
    </main>
    </div>
  );
}
