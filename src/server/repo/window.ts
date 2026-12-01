import { SEED_NOW } from '@/data/dataset';

/* ════════════════════════════════════════════════════════════════════
   Reference window for the dashboard (decision D12).

   The 12-month trend and the "added in the last 30 days" count end at the
   newest live product, not at the wall clock. The seeded corpus is dated
   around SEED_NOW, so a wall-clock anchor would leave the trend flat at
   zero. With no products at all, SEED_NOW's month is used. Both adapters
   call this one helper, so they cannot disagree about the window.
   ════════════════════════════════════════════════════════════════════ */

const DAY_MS = 86_400_000;

/** Calendar months in the trend. */
export const TREND_MONTHS = 12;
/** Days in the "added in the last N days" count. */
export const RECENT_DAYS = 30;

export interface TrendMonth {
  /** `YYYY-MM`, compared against the start of each ISO createdAt string. */
  key: string;
  /** Short month name. The window's last month reads "Jun (so far)" while the reference instant is before its end. */
  label: string;
}

export interface TrendWindow {
  /** Reference instant (ISO): newest live product's createdAt, or SEED_NOW when there is none. */
  end: string;
  /** Oldest first. The last entry is the month of `end`. */
  months: TrendMonth[];
  /** Products created at or after this instant (ISO) count as added in the last RECENT_DAYS days. */
  since: string;
}

export function trendWindow(newestProductCreatedAt: string | null | undefined): TrendWindow {
  const parsed = newestProductCreatedAt ? new Date(newestProductCreatedAt) : SEED_NOW;
  const end = Number.isNaN(parsed.getTime()) ? SEED_NOW : parsed;
  const endMs = end.getTime();
  const year = end.getUTCFullYear();
  const month = end.getUTCMonth();
  const monthEndMs = Date.UTC(year, month + 1, 1) - 1;

  const months: TrendMonth[] = [];
  for (let back = TREND_MONTHS - 1; back >= 0; back -= 1) {
    const first = new Date(Date.UTC(year, month - back, 1));
    const short = first.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
    const partial = back === 0 && endMs < monthEndMs;
    months.push({
      key: `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`,
      label: partial ? `${short} (so far)` : short,
    });
  }

  return {
    end: end.toISOString(),
    months,
    since: new Date(endMs - RECENT_DAYS * DAY_MS).toISOString(),
  };
}
