import type { Paginated } from '@/lib/types';

/**
 * Walks every page of a repository list, so a report covers every matching row
 * rather than the first page (decision D4). Stops at the last page the list
 * reports, and at an empty page as a guard against a miscounted total.
 */
export async function everyRow<T>(load: (page: number) => Promise<Paginated<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await load(page);
    for (const row of result.rows) rows.push(row);
    if (result.rows.length === 0 || page >= result.pageCount) return rows;
  }
}
