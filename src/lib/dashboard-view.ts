import { formatNumber } from '@/lib/format';
import { PRODUCT_STATUSES, type AuditLog, type CountBucket, type ProductStatus } from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   Pure derivations for the dashboard and analytics pages.

   Nothing here touches the repository or React. Pages load rows, then
   call these helpers, so the rules that users can see (zero-filled
   statuses, "No supplier" wording, link targets, the busiest month,
   which audit rows may link) are tested without a browser.

   Every link built here uses only parameters that parseProductQuery and
   parseCompanyQuery accept (src/lib/validation.ts). tests/dashboard-view
   parses each one to keep it that way.
   ════════════════════════════════════════════════════════════════════ */

/** A bar or legend row: a value with an optional drill-down href. */
export interface LinkedRow {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/* ── Links ──────────────────────────────────────────────────────── */

function withQuery(path: string, search: URLSearchParams): string {
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

/** Product list link. Sort keys are the ones PRODUCT_SORT_KEYS lists. */
export function productsHref(
  params: {
    status?: ProductStatus;
    application?: string;
    category?: string;
    sort?: 'companyCount' | 'createdAt';
    dir?: 'asc' | 'desc';
  } = {},
): string {
  const search = new URLSearchParams();
  if (params.status) search.set('status', params.status);
  if (params.application) search.set('application', params.application);
  if (params.category) search.set('category', params.category);
  if (params.sort) search.set('sort', params.sort);
  if (params.dir) search.set('dir', params.dir);
  return withQuery('/products', search);
}

/** Company list link, by location id or capability key. */
export function companiesHref(params: { location?: string; equipment?: string; sort?: 'createdAt'; dir?: 'desc' } = {}): string {
  const search = new URLSearchParams();
  if (params.location) search.set('location', params.location);
  if (params.equipment) search.set('equipment', params.equipment);
  if (params.sort) search.set('sort', params.sort);
  if (params.dir) search.set('dir', params.dir);
  return withQuery('/companies', search);
}

/* ── Statuses ───────────────────────────────────────────────────── */

/** Every product status in the fixed order, zero counts included: the legend lists them, the stack draws none. */
export function statusRows(byStatus: CountBucket[]): LinkedRow[] {
  return PRODUCT_STATUSES.map((status) => ({
    key: status,
    label: status,
    value: byStatus.find((bucket) => bucket.key === status)?.value ?? 0,
    href: productsHref({ status }),
  }));
}

/* ── Supply ─────────────────────────────────────────────────────── */

export interface SupplyRow {
  id: string;
  name: string;
  slug: string;
  casNumber: string;
  status: ProductStatus;
  companyCount: number;
}

/**
 * The supply watchlist: live products with no supplier or exactly one.
 * Products with no supplier come first, then by name.
 */
export function supplierWatchlist<T extends SupplyRow>(products: T[], limit = 5): T[] {
  return products
    .filter((product) => product.companyCount <= 1)
    .sort((a, b) => a.companyCount - b.companyCount || compareText(a.name, b.name))
    .slice(0, limit);
}

export function singleSupplierCount(products: Pick<SupplyRow, 'companyCount'>[]): number {
  return products.filter((product) => product.companyCount === 1).length;
}

export function noSupplierCount(products: Pick<SupplyRow, 'companyCount'>[]): number {
  return products.filter((product) => product.companyCount === 0).length;
}

/** Wording for a supplier count. Zero reads "No supplier", never "0". */
export function supplierLabel(companyCount: number): { text: string; severity: 'none' | 'single' | 'multi' } {
  if (companyCount <= 0) return { text: 'No supplier', severity: 'none' };
  if (companyCount === 1) return { text: '1 supplier', severity: 'single' };
  return { text: `${companyCount} suppliers`, severity: 'multi' };
}

/* ── Trend ──────────────────────────────────────────────────────── */

export interface MonthlyAddition {
  month: string;
  products: number;
  companies: number;
}

export interface TrendSummary {
  products: number;
  companies: number;
  /** The month with the most additions. A tie goes to the later month. Null when nothing was added. */
  busiest: { month: string; total: number } | null;
}

/** Totals for the twelve trend months. `months` is oldest first, as the dashboard returns it. */
export function trendSummary(months: MonthlyAddition[]): TrendSummary {
  let products = 0;
  let companies = 0;
  let busiest: TrendSummary['busiest'] = null;
  for (const month of months) {
    products += month.products;
    companies += month.companies;
    const total = month.products + month.companies;
    if (total > 0 && (!busiest || total >= busiest.total)) busiest = { month: month.month, total };
  }
  return { products, companies, busiest };
}

/** The trend's two series, in legend order. The labels match the TrendChart legend. */
export const TREND_SERIES = [
  { key: 'products', label: 'Products added' },
  { key: 'companies', label: 'Companies added' },
];

/** Chart rows for the trend: one row per month, with a value per series (products, companies). */
export function trendChartRows(
  months: MonthlyAddition[],
): Array<{ key: string; label: string; value: number; values: Record<string, number> }> {
  return months.map((month) => ({
    key: month.month,
    label: month.month,
    value: month.products + month.companies,
    values: { products: month.products, companies: month.companies },
  }));
}

/* ── Activity ───────────────────────────────────────────────────── */

/** Live ids mapped to slugs. Rows missing here are deleted or unknown, so they get no link. */
export interface SlugIndex {
  products: ReadonlyMap<string, string>;
  companies: ReadonlyMap<string, string>;
}

/**
 * Where an audit row links. Deletions and rows for other entities are plain
 * text, and so is any row whose record is no longer live.
 */
export function activityHref(entry: Pick<AuditLog, 'action' | 'entity' | 'entityId'>, slugs: SlugIndex): string | null {
  if (entry.action === 'DELETE') return null;
  if (entry.entity === 'product') {
    const slug = slugs.products.get(entry.entityId);
    return slug ? `/products/${encodeURIComponent(slug)}` : null;
  }
  if (entry.entity === 'company') {
    const slug = slugs.companies.get(entry.entityId);
    return slug ? `/companies/${encodeURIComponent(slug)}` : null;
  }
  return null;
}

/* ── Chart rows ─────────────────────────────────────────────────── */

/** The first `limit` capability buckets, each linked to the companies that have it. */
export function equipmentRows(buckets: CountBucket[], limit = 6): LinkedRow[] {
  return buckets.slice(0, limit).map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    value: bucket.value,
    href: companiesHref({ equipment: bucket.key }),
  }));
}

/** One line of text for a chart's figure: the total, the number of groups in use, and the largest. */
export function chartSummary(rows: LinkedRow[], noun: string): string {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const active = rows.filter((row) => row.value > 0);
  if (total === 0 || active.length === 0) return `No ${noun} yet.`;
  const largest = active.reduce((best, row) => (row.value > best.value ? row : best), active[0]!);
  const groups = active.length === 1 ? 'group' : 'groups';
  return `${formatNumber(total)} ${noun} across ${active.length} ${groups}. Largest: ${largest.label}, ${formatNumber(largest.value)}.`;
}

/**
 * The largest row, for a chart whose rows overlap: the same product or
 * company can sit in several rows, so their sum is not a total. (Top
 * suppliers, and capabilities across suppliers.)
 */
export function leaderSummary(rows: LinkedRow[], noun: string): string {
  const active = rows.filter((row) => row.value > 0);
  if (active.length === 0) return `No ${noun} yet.`;
  const largest = active.reduce((best, row) => (row.value > best.value ? row : best), active[0]!);
  return `Largest: ${largest.label}, ${formatNumber(largest.value)} ${noun}.`;
}

/** Share of a whole, rounded, for captions. A zero whole reads 0%. */
export function percentOf(part: number, whole: number): number {
  return Math.round((part / Math.max(1, whole)) * 100);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
