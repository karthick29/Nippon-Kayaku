import Link from 'next/link';
import { Suspense } from 'react';
import { ChartNoAxesColumn, FileText, Plus } from 'lucide-react';
import { Badge } from '@/components/vbds';
import { statusTone } from '@/lib/status';
import { SectionBoundary } from './SectionBoundary';
import { DashboardSearch } from './DashboardSearch';
import { loadDashboard } from './load';

/* ════════════════════════════════════════════════════════════════════
   The workspace rail: search, the tasks people start from, and the five
   newest products. Beside the groups on wide screens; a strip above them
   below 1200px.
   ════════════════════════════════════════════════════════════════════ */

export function WorkspaceRail({ canCreate }: { canCreate: boolean }) {
  return (
    <aside className="astra-dash-rail" aria-label="Quick actions">
      <DashboardSearch />

      <ul className="astra-dash-actions">
        {canCreate && (
          <li>
            <Link href="/products/new" className="astra-dash-action">
              <Plus size={14} aria-hidden="true" />
              Add product
            </Link>
          </li>
        )}
        <li>
          <Link href="/analytics" className="astra-dash-action">
            <ChartNoAxesColumn size={14} aria-hidden="true" />
            Analytics
          </Link>
        </li>
        <li>
          <Link href="/reports" className="astra-dash-action">
            <FileText size={14} aria-hidden="true" />
            Reports
          </Link>
        </li>
      </ul>

      <SectionBoundary title="Recent">
        <Suspense fallback={<div className="astra-dash-skeleton astra-dash-skeleton--rail" aria-hidden="true" />}>
          <RailRecent />
        </Suspense>
      </SectionBoundary>
    </aside>
  );
}

async function RailRecent() {
  const metrics = await loadDashboard();
  const recent = metrics.recentProducts.slice(0, 5);

  return (
    <div className="astra-dash-rail__recent">
      <h2 className="astra-dash-rail__title">Recent</h2>
      {recent.length === 0 ? (
        <p className="astra-dash-empty">No products yet</p>
      ) : (
        <ul className="astra-dash-rail__list">
          {recent.map((product) => (
            <li key={product.id}>
              <Link href={`/products/${product.slug}`} className="astra-dash-rail__item">
                <span className="astra-dash-rail__name">{product.name}</span>
                <span className="astra-dash-rail__meta">
                  <span className="astra-dash-rail__cas">{product.casNumber}</span>
                  <Badge tone={statusTone(product.status)} size="sm">
                    {product.status}
                  </Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
