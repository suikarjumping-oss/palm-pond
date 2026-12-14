/** 今天誰在家、誰出門，以及池塘小抄要顯示的魚兒名冊。 */
import type { KoiProfile } from './constants';
import {
  awayToday, growthStage, patternLabel, personalityNote, profilesFromRows,
  type FishRow, type GrowthStageInfo,
} from './fish';
import type { PondStats, PondStore } from './store';

export interface RosterFish {
  profile: KoiProfile;
  id: string;
  name: string;
  variety: string;
  stage: GrowthStageInfo;
  personality: string;
  bornOn: string | null;
}

export interface PondRoster {
  home: RosterFish[];
  away: RosterFish[];
  stats: PondStats;
  reunionDays: number;
}

/** 依存檔列出今天出門的魚（當天出生的小魚不出門）。 */
export function awayIdsToday(rows: readonly FishRow[], dayKey: string): Set<string> {
  const bornToday = new Set(rows.filter((row) => row.bornOn === dayKey).map((row) => row.id));
  return new Set(awayToday(rows.map((row) => row.id), dayKey, bornToday));
}

/** 今天會出現在池裡的魚。 */
export function visibleProfiles(rows: readonly FishRow[], dayKey: string): KoiProfile[] {
  const away = awayIdsToday(rows, dayKey);
  return profilesFromRows(rows).filter((profile) => !away.has(profile.id));
}

export function readRoster(store: PondStore, dayKey: string, reunionDays: number): PondRoster {
  const rows = store.open();
  const profileById = new Map(profilesFromRows(rows).map((p) => [p.id, p]));
  const away = awayIdsToday(rows, dayKey);
  const toItem = (row: FishRow): RosterFish => ({
    profile: profileById.get(row.id)!,
    id: row.id,
    name: row.name,
    variety: patternLabel(row.pattern),
    stage: growthStage(row),
    personality: personalityNote(profileById.get(row.id)!),
    bornOn: row.bornOn,
  });
  return {
    home: rows.filter((row) => !away.has(row.id)).map(toItem),
    away: rows.filter((row) => away.has(row.id)).map(toItem),
    stats: store.stats(dayKey),
    reunionDays,
  };
}
