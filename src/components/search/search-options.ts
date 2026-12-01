/* ════════════════════════════════════════════════════════════════════
   Search page options that the server page and the client controls both
   read. Kept out of SearchControls.tsx: importing a value from a
   'use client' module into server code yields a client reference, not
   the value.
   ════════════════════════════════════════════════════════════════════ */

import type { ProductSortKey } from '@/lib/types';

export interface SearchSortOption {
  /** The `sort` URL value. `relevance` is the absence of a sort. */
  value: string;
  label: string;
  /** Repository sort key, one the product parser accepts. Undefined for relevance. */
  sort?: ProductSortKey;
  /** Each option owns its direction; the URL carries only the sort key. */
  dir?: 'asc' | 'desc';
}

export const SEARCH_SORTS: SearchSortOption[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'name', label: 'Name A–Z', sort: 'name', dir: 'asc' },
  { value: 'casNumber', label: 'CAS number', sort: 'casNumber', dir: 'asc' },
  { value: 'companyCount', label: 'Most suppliers', sort: 'companyCount', dir: 'desc' },
  { value: 'createdAt', label: 'Recently added', sort: 'createdAt', dir: 'desc' },
];

/** The sort the repository should use for this URL. Unknown keys mean relevance. */
export function resolveSort(params: URLSearchParams): { sort?: ProductSortKey; dir?: 'asc' | 'desc' } {
  const option = SEARCH_SORTS.find((o) => o.sort !== undefined && o.value === params.get('sort'));
  return option ? { sort: option.sort, dir: option.dir } : {};
}

/** The sort select's value for this URL: the matching option, or relevance. */
export function sortOptionValue(params: URLSearchParams): string {
  const key = params.get('sort');
  return SEARCH_SORTS.find((o) => o.value === key)?.value ?? 'relevance';
}

/** The minimum-similarity choices the select offers. */
export const SIMILARITY_THRESHOLDS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] as const;

/**
 * The threshold the server should use: the nearest offered value, so the
 * results always match what the select shows. Absent or unreadable is 0.5.
 */
export function snapThreshold(raw: string | null): number {
  if (raw === null || raw.trim() === '') return 0.5;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0.5;
  return SIMILARITY_THRESHOLDS.reduce((best, v) => (Math.abs(v - n) < Math.abs(best - n) ? v : best));
}

/** Moving between text and a structure mode changes what the query means, so the query is cleared. */
export function changesQueryKind(from: string, to: string): boolean {
  return (from === 'text') !== (to === 'text');
}
