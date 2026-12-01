import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { Button, Card, CardHeader, EmptyState } from '@/components/vbds';
import { cx } from '@/lib/cn';
import { noSupplierCount, productsHref, singleSupplierCount, supplierLabel, supplierWatchlist } from '@/lib/dashboard-view';
import { loadProducts } from './load';
import { KpiTile } from './KpiTile';

/* ════════════════════════════════════════════════════════════════════
   Single-supplier risk: one KPI and one watchlist, both read from the
   product walk. They sit in their own boundary, so a failure here leaves
   the rest of the group in place.
   ════════════════════════════════════════════════════════════════════ */

const SINGLE_SUPPLIER_LIST = productsHref({ sort: 'companyCount', dir: 'asc' });

export async function SingleSupplierKpi() {
  const products = await loadProducts();
  const none = noSupplierCount(products);
  return (
    <KpiTile
      label="Single-supplier products"
      value={singleSupplierCount(products)}
      caption={`${none} with no supplier`}
      href={SINGLE_SUPPLIER_LIST}
      target="products sorted by supplier count, fewest first"
    />
  );
}

export async function SupplierWatchlist() {
  const products = await loadProducts();
  const rows = supplierWatchlist(products, 5);

  return (
    <Card padding="md" className="astra-dash-card">
      <CardHeader
        title="Supply watchlist"
        subtitle="Products with one supplier or none"
        action={
          <Button variant="text" size="sm" href={SINGLE_SUPPLIER_LIST}>
            All
          </Button>
        }
      />
      {rows.length === 0 ? (
        <EmptyState size="sm" title="No single-supplier products" />
      ) : (
        <ul className="astra-dash-watch">
          {rows.map((product) => {
            const label = supplierLabel(product.companyCount);
            return (
              <li key={product.id}>
                <Link href={`/products/${product.slug}?tab=companies`} className="astra-dash-watch__row">
                  <span className="astra-dash-watch__main">
                    <span className="astra-dash-watch__name">{product.name}</span>
                    <span className="astra-dash-watch__cas">{product.casNumber}</span>
                  </span>
                  <span className={cx('astra-dash-supply', label.severity === 'none' && 'astra-dash-supply--danger')}>
                    <TriangleAlert size={12} aria-hidden="true" />
                    {label.text}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
