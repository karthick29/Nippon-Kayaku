import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ZodError } from 'zod';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/page/PageHeader';
import { Button, TableSkeleton } from '@/components/vbds';
import { APPLICATIONS } from '@/data/masters';
import type { ProductQuery, ProductRow } from '@/lib/types';
import { parseProductQuery } from '@/lib/validation';
import { auth } from '@/server/auth';
import { can } from '@/server/rbac';
import { repo } from '@/server/repo';
import { ProductsTable } from './ProductsTable';
import { PRODUCT_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: 'Products' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const resolved = await searchParams;
  const session = await auth();

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved)) {
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else if (value !== undefined) params.set(key, value);
  }

  return (
    <div className="astra-page astra-page--wide">
      <PageHeader
        title="Products"
        subtitle="Every chemical in the catalogue, with the companies that can supply it."
        crumbs={[{ label: PRODUCT_NAME, href: '/dashboard' }, { label: 'Products' }]}
        actions={
          can(session?.user.role, 'product:create') ? (
            <Button href="/products/new" icon={<Plus size={14} />}>
              Add Product
            </Button>
          ) : undefined
        }
      />

      <Suspense fallback={<TableSkeleton rows={10} cols={7} />}>
        <ProductsTableLoader params={params} role={session?.user.role ?? 'VIEWER'} />
      </Suspense>
    </div>
  );
}

async function ProductsTableLoader({
  params,
  role,
}: {
  params: URLSearchParams;
  role: 'ADMIN' | 'MANAGER' | 'ANALYST' | 'VIEWER';
}) {
  // The table filters, sorts, pages and exports in the browser, so it gets every matching row.
  const products = await allMatchingProducts(parseListQuery(params));

  return <ProductsTable products={products} applications={APPLICATIONS} role={role} />;
}

/** Reads the list's query string. An unknown ?sort= falls back to the default order instead of an error page. */
function parseListQuery(params: URLSearchParams): ProductQuery {
  try {
    return parseProductQuery(params);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    const withoutSort = new URLSearchParams(params);
    withoutSort.delete('sort');
    return parseProductQuery(withoutSort);
  }
}

/** Every row the query matches. A repository list returns at most 200 rows per call, so walk the pages. */
async function allMatchingProducts(query: ProductQuery): Promise<ProductRow[]> {
  const rows: ProductRow[] = [];
  for (let page = 1; ; page += 1) {
    const result = await repo.listProducts({ ...query, page, pageSize: 200 });
    rows.push(...result.rows);
    if (page >= result.pageCount) return rows;
  }
}
