import { cache } from 'react';
import type { CompanyRow, ProductRow } from '@/lib/types';
import { repo } from '@/server/repo';

/* ════════════════════════════════════════════════════════════════════
   Cached loaders for the dashboard and analytics pages.

   React cache() runs each loader once per render, however many groups
   ask for it. The dashboard, the rail and the analytics page share these.
   Both adapters cap pageSize at 200, so the walks below read every row
   in batches of that size.
   ════════════════════════════════════════════════════════════════════ */

const PAGE_SIZE = 200;

async function walkAll<T>(fetchPage: (page: number) => Promise<{ rows: T[]; pageCount: number }>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await fetchPage(page);
    all.push(...result.rows);
    if (page >= result.pageCount || result.rows.length === 0) return all;
  }
}

/** Every dashboard metric, with the trend and the recent lists as the repository returns them. */
export const loadDashboard = cache(() => repo.dashboard());

/** Every live product, by name. */
export const loadProducts = cache((): Promise<ProductRow[]> =>
  walkAll((page) => repo.listProducts({ page, pageSize: PAGE_SIZE, sort: 'name' })),
);

/** Every live company, by name, with its live product count. */
export const loadCompanies = cache((): Promise<CompanyRow[]> =>
  walkAll((page) => repo.listCompanies({ page, pageSize: PAGE_SIZE, sort: 'name' })),
);

/** Live ids to slugs, for building links from ids (buckets and audit rows carry ids). */
export const loadSlugIndex = cache(async () => {
  const [products, companies] = await Promise.all([loadProducts(), loadCompanies()]);
  return {
    products: new Map(products.map((p) => [p.id, p.slug] as const)),
    companies: new Map(companies.map((c) => [c.id, c.slug] as const)),
  };
});
