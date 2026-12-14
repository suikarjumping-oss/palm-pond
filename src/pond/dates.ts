/** 日期一律用訪客瀏覽器的當地時間，格式 YYYY-MM-DD。 */
export function localDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** YYYY-MM-DD → 從 1970-01-01 起算的天數；格式不對回 null。 */
export function dayNumber(key: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  // Date.UTC 會把 2 月 30 日自動推進 3 月，存檔校驗不能放行。
  return new Date(ms).toISOString().slice(0, 10) === key ? Math.floor(ms / 86_400_000) : null;
}
