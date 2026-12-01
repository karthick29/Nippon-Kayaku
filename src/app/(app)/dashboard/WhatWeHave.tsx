import { Plus } from 'lucide-react';
import { ChartCard } from '@/components/charts/ChartCard';
import { MagnitudeBars } from '@/components/charts/MagnitudeBars';
import { StatusStack } from '@/components/charts/StatusStack';
import { withHref } from '@/components/charts/chart-theme';
import { Button, EmptyState } from '@/components/vbds';
import { chartSummary, percentOf, productsHref, statusRows } from '@/lib/dashboard-view';
import { loadDashboard } from './load';
import { GROUPS } from './groups';
import { KpiTile } from './KpiTile';
import { WorkspaceGroup } from './WorkspaceGroup';

/** Group 1: the catalogue's size, lifecycle and application spread. */
export async function WhatWeHave({ canCreate }: { canCreate: boolean }) {
  const m = await loadDashboard();
  const statuses = statusRows(m.byStatus);
  const applications = withHref(m.byApplication, '/products?application=');

  return (
    <WorkspaceGroup id={GROUPS.have.id} title={GROUPS.have.title} subtitle={GROUPS.have.subtitle}>
      {m.totalProducts === 0 && (
        <EmptyState
          title="No products yet"
          description="Add one or import a CSV."
          action={
            canCreate ? (
              <Button href="/products/new" icon={<Plus size={14} />}>
                Add product
              </Button>
            ) : undefined
          }
        />
      )}

      <div className="astra-dash-kpis">
        <KpiTile
          focal
          label="Products"
          value={m.totalProducts}
          caption={`${m.productsAddedLast30d} added in 30 days`}
          href="/products"
          target="the product list"
        />
        <KpiTile
          label="Commercial"
          value={m.commercialProducts}
          caption={`${percentOf(m.commercialProducts, m.totalProducts)}% of products`}
          href={productsHref({ status: 'Commercial' })}
          target="commercial products"
        />
        <KpiTile
          label="In development"
          value={m.developmentProducts}
          caption={`${percentOf(m.developmentProducts, m.totalProducts)}% of products`}
          href={productsHref({ status: 'Development' })}
          target="products in development"
        />
        <KpiTile
          label="Applications"
          value={m.totalApplications}
          caption="with at least one product"
          href="/products"
          target="the product list"
        />
      </div>

      <div className="astra-dash-cards">
        <ChartCard
          title="Products by status"
          subtitle="Lifecycle composition"
          valueLabel="Products"
          summary={chartSummary(statuses, 'products')}
          data={statuses}
        >
          <StatusStack data={statuses} />
        </ChartCard>

        <ChartCard
          title="Products by application"
          subtitle="Where the portfolio is concentrated"
          valueLabel="Products"
          summary={chartSummary(applications, 'products')}
          data={applications}
        >
          <MagnitudeBars data={applications} limit={8} />
        </ChartCard>
      </div>
    </WorkspaceGroup>
  );
}
