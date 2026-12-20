/**
 * What the AI design cost per day (Claude only; other providers bill their own way), and the warning above a
 * daily amount: past it, Partailor asks before each further request. Kept by the server (Partailor Server) or in
 * the browser (Partailor Online); only the last few days are kept.
 */
export interface SpendLog {
  /** Local date (YYYY-MM-DD) → US dollars. */
  days: Record<string, number>;
}

const KEEP_DAYS = 14;

export const EMPTY_SPEND: SpendLog = { days: {} };

/** The local calendar day of `now`. */
export function dayKey(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function addSpend(log: SpendLog, usd: number, now = new Date()): SpendLog {
  if (!(usd > 0)) return log;
  const day = dayKey(now);
  const days = { ...log.days, [day]: (log.days[day] ?? 0) + usd };
  const kept = Object.keys(days).sort().slice(-KEEP_DAYS);
  return { days: Object.fromEntries(kept.map((d) => [d, days[d]!])) };
}

export const spentToday = (log: SpendLog, now = new Date()): number => log.days[dayKey(now)] ?? 0;

/** A warning amount: a positive number of dollars, or undefined for none. */
export function cleanLimit(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
}

/** Whether a new request needs the user's go-ahead: today's spending has reached the warning amount. */
export const overDailyLimit = (log: SpendLog, limit: number | undefined, now = new Date()): boolean => limit !== undefined && spentToday(log, now) >= limit;

/** Whether a finished turn is billed by Partailor's count (Claude models). */
export const pricedModel = (model: string) => model.startsWith("claude-");
