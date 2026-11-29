/** 依「距離上次來訪幾天」決定開場要不要問候、問候哪一種。 */
import { REUNION_AWAY_DAYS } from './constants';
import { pickDailyGreeting, pickReunionGreeting } from './poems';
import { weatherAt } from './weather';

export interface GreetingBanner {
  text: string;
  sub?: string;
  reunion: boolean;
}

export interface VisitOpening {
  /** 久別重逢的天數；不是重逢就是 0。 */
  reunionDays: number;
  banner: GreetingBanner | null;
}

/** gap：距離上次來訪的天數（同一天再開為 0）。 */
export function visitOpening(gap: number, date: Date): VisitOpening {
  const seed = date.getFullYear() * 1000 + date.getMonth() * 40 + date.getDate();
  if (gap >= REUNION_AWAY_DAYS) {
    return { reunionDays: gap, banner: { text: pickReunionGreeting(seed), sub: '歡迎回來', reunion: true } };
  }
  if (gap >= 1) {
    return {
      reunionDays: 0,
      banner: { text: pickDailyGreeting({ hour: date.getHours(), env: weatherAt(date), seed }), reunion: false },
    };
  }
  return { reunionDays: 0, banner: null };
}
