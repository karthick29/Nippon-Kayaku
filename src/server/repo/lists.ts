import { bestMatch } from '@/lib/search-core';
import {
  COMPANY_SORT_KEYS,
  PRODUCT_SORT_KEYS,
  type CompanyQuery,
  type CompanyRow,
  type Paginated,
  type ProductQuery,
  type ProductRow,
} from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   List semantics shared by both adapters.

   Filtering may run in SQL (Prisma) or in memory, but ordering, fuzzy
   ranking and pagination always run here, so both adapters return the
   same rows in the same order. Unknown sort keys are ignored, as if no
   sort had been asked for.
   ════════════════════════════════════════════════════════════════════ */

/** Page bounds, clamped the same way for every list. */
export function pageBounds(total: number, page = 1, pageSize = 25) {
  const size = Math.max(1, Math.min(200, pageSize));
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pageCount);
  return { page: current, pageSize: size, pageCount, skip: (current - 1) * size };
}

export function paginate<T>(rows: T[], page?: number, pageSize?: number): Paginated<T> {
  const bounds = pageBounds(rows.length, page, pageSize);
  return {
    rows: rows.slice(bounds.skip, bounds.skip + bounds.pageSize),
    total: rows.length,
    page: bounds.page,
    pageSize: bounds.pageSize,
    pageCount: bounds.pageCount,
  };
}

/**
 * Window for the audit trail (`pageAuditLogs`). Unlike `paginate`, a page past
 * the end is empty rather than clamped, so `total` stays the real count. Callers
 * clamp their own input; the guard here only keeps the arithmetic sane.
 */
export function pageWindow(page: number, pageSize: number): { page: number; pageSize: number; skip: number } {
  const size = Number.isFinite(pageSize) ? Math.min(200, Math.max(1, Math.floor(pageSize))) : 50;
  const current = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  return { page: current, pageSize: size, skip: (current - 1) * size };
}

export function pageCountFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Numbers compare as numbers; text compares with numeric runs, so "Sodium 2" sorts before "Sodium 10". */
export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
}

/** Canonical tie-break. Slugs are unique and the same in both adapters, so ties resolve identically. */
export function bySlug(a: { slug: string }, b: { slug: string }): number {
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

export function productScore(row: ProductRow, q: string): number {
  return bestMatch(q, [
    { name: 'name', value: row.name, weight: 1 },
    { name: 'casNumber', value: row.casNumber, weight: 1, cas: true },
    { name: 'synonyms', value: row.synonyms.join(' '), weight: 0.8 },
    { name: 'molecularFormula', value: row.molecularFormula, weight: 0.7 },
    { name: 'applicationName', value: row.applicationName, weight: 0.6 },
    { name: 'categoryName', value: row.categoryName, weight: 0.5 },
    { name: 'companies', value: row.companies.map((c) => c.name).join(' '), weight: 0.55 },
    { name: 'description', value: row.description, weight: 0.25 },
  ]).score;
}

export function companyScore(row: CompanyRow, q: string): number {
  return bestMatch(q, [
    { name: 'name', value: row.name, weight: 1 },
    { name: 'locationName', value: row.locationName, weight: 0.7 },
    { name: 'strength', value: row.strength, weight: 0.6 },
    { name: 'remarks', value: row.remarks, weight: 0.3 },
  ]).score;
}

/**
 * Order rule, identical in both adapters:
 *  1. canonical slug order;
 *  2. a text query keeps only matches and ranks them by score (best first);
 *  3. an explicit sort key replaces the ranking (stable, so ties keep the
 *     order from step 2), with `dir` applied;
 *  4. with no text query and no sort key, rows come in name order.
 */
function finishList<T extends { slug: string }>(
  rows: T[],
  options: {
    q?: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
    allowed: readonly string[];
    score: (row: T, q: string) => number;
  },
): Paginated<T> {
  let ordered = [...rows].sort(bySlug);
  const key = options.sort && options.allowed.includes(options.sort) ? options.sort : undefined;

  const text = options.q?.trim();
  if (text) {
    ordered = ordered
      .map((row) => ({ row, score: options.score(row, text) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((s) => s.row);
    if (!key) return paginate(ordered, options.page, options.pageSize);
  }

  const sign = options.dir === 'desc' ? -1 : 1;
  const field = key ?? 'name';
  ordered.sort(
    (a, b) =>
      compareValues((a as Record<string, unknown>)[field], (b as Record<string, unknown>)[field]) * sign,
  );
  return paginate(ordered, options.page, options.pageSize);
}

export function finishProductList(rows: ProductRow[], query: ProductQuery): Paginated<ProductRow> {
  return finishList(rows, {
    q: query.q,
    sort: query.sort,
    dir: query.dir,
    page: query.page,
    pageSize: query.pageSize,
    allowed: PRODUCT_SORT_KEYS,
    score: productScore,
  });
}

export function finishCompanyList(rows: CompanyRow[], query: CompanyQuery): Paginated<CompanyRow> {
  return finishList(rows, {
    q: query.q,
    sort: query.sort,
    dir: query.dir,
    page: query.page,
    pageSize: query.pageSize,
    allowed: COMPANY_SORT_KEYS,
    score: companyScore,
  });
}
