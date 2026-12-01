import type { ProductStatus } from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   Chart theme.

   The palette is validated (dataviz validator, both modes) and lives in
   src/styles/tokens.css. Rules encoded here:

     · Categorical hues are assigned in FIXED ORDER, never cycled. A
       status always takes the same slot, by name (statusColor), so a
       status keeps its colour when another status is empty.
     · All-pairs forms (donut, scatter) would need the first three slots
       only. No chart here uses one, so the cap is not coded.
     · Light-mode slots 3, 4 and 5 sit below 3:1 contrast on the light
       surface, so every chart ships visible value labels AND a table
       view. ChartCard's table is that relief, not an optional extra.
     · Never a dual axis. Two measures of different scale become two
       charts or an indexed series.
   ════════════════════════════════════════════════════════════════════ */

/** Fixed categorical order. Reference by index; never rotate. */
export const SERIES = [
  'var(--vbds-chart-1)',
  'var(--vbds-chart-2)',
  'var(--vbds-chart-3)',
  'var(--vbds-chart-4)',
  'var(--vbds-chart-5)',
  'var(--vbds-chart-6)',
  'var(--vbds-chart-7)',
  'var(--vbds-chart-8)',
] as const;

export const GRID = 'var(--vbds-chart-grid)';
export const AXIS = 'var(--vbds-chart-axis)';

/** Fill for a value that has no slot of its own. */
const OTHER_SERIES = 'var(--vbds-text-tertiary)';

/** Product status → palette slot. Fixed by name, in the order the statuses are defined. */
const STATUS_SLOT: Record<ProductStatus, number> = {
  Commercial: 0,
  Development: 1,
  Pilot: 2,
  Discontinued: 3,
};

/** The colour of a product status. Unknown names get the neutral fill, never a cycled hue. */
export function statusColor(status: string): string {
  if (!Object.prototype.hasOwnProperty.call(STATUS_SLOT, status)) return OTHER_SERIES;
  return SERIES[STATUS_SLOT[status as ProductStatus]];
}

/**
 * The segments a stacked bar draws: one per row with a value, in row order,
 * each in its colour (the row's own, else the status slot). Zero rows draw
 * nothing; the legend still lists them.
 */
export function stackSegments(
  rows: Array<{ key: string; value: number; color?: string }>,
): Array<{ key: string; value: number; color: string }> {
  return rows
    .filter((row) => row.value > 0)
    .map((row) => ({ key: row.key, value: row.value, color: row.color ?? statusColor(row.key) }));
}

/** Recharts axis tick styling: recessive by design. */
export const axisTick = {
  fill: 'var(--vbds-text-secondary)',
  fontSize: 11,
  fontFamily: 'var(--vbds-font)',
} as const;

/* ── Drill-down helpers ─────────────────────────────────────────── */

interface Bucket {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/**
 * Attaches a drill-down href to each bucket by appending its key to a
 * base path. Server components call this before handing data to a chart:
 * a callback prop cannot cross the Server→Client boundary, so the link
 * has to be part of the serialized data.
 */
export function withHref<T extends Bucket>(buckets: T[], base: string): T[] {
  return buckets.map((b) => ({ ...b, href: `${base}${encodeURIComponent(b.key)}` }));
}

/**
 * Company buckets link to the company page. The bucket key is the company
 * id; `slugs` maps ids to slugs. A bucket with no live slug gets no link.
 */
export function withCompanyHref<T extends Bucket>(buckets: T[], slugs: ReadonlyMap<string, string>): T[] {
  return buckets.map((b) => {
    const slug = slugs.get(b.key);
    return slug ? { ...b, href: `/companies/${encodeURIComponent(slug)}` } : b;
  });
}
