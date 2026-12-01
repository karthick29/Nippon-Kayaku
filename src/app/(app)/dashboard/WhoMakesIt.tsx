import { Suspense } from 'react';
import { ChartCard } from '@/components/charts/ChartCard';
import { MagnitudeBars } from '@/components/charts/MagnitudeBars';
import { withCompanyHref, withHref } from '@/components/charts/chart-theme';
import { EmptyState } from '@/components/vbds';
import { chartSummary, equipmentRows, leaderSummary, productsHref } from '@/lib/dashboard-view';
import { loadCompanies, loadDashboard } from './load';
import { GROUPS } from './groups';
import { KpiTile } from './KpiTile';
import { SectionBoundary } from './SectionBoundary';
import { SingleSupplierKpi, SupplierWatchlist } from './SupplyWatch';
import { WorkspaceGroup } from './WorkspaceGroup';

/** Group 2: who makes the portfolio, with what, and where. */
export async function WhoMakesIt() {
  const [m, companies] = await Promise.all([loadDashboard(), loadCompanies()]);
  const slugs = new Map(companies.map((c) => [c.id, c.slug] as const));
  const topSuppliers = withCompanyHref(m.topCompanies, slugs);
  const equipment = equipmentRows(m.equipmentAvailability, 6);
  const cities = withHref(m.byCity, '/companies?location=');

  return (
    <WorkspaceGroup id={GROUPS.who.id} title={GROUPS.who.title} subtitle={GROUPS.who.subtitle}>
      <div className="astra-dash-kpis">
        <KpiTile
          label="Suppliers"
          value={m.totalCompanies}
          caption={`${m.totalLocations} locations`}
          href="/companies"
          target="the supplier list"
        />
        <KpiTile
          label="Suppliers per product"
          value={m.avgCompaniesPerProduct}
          caption="average across live products"
          href={productsHref({ sort: 'companyCount', dir: 'desc' })}
          target="products, most suppliers first"
        />
        {/* Its own boundary: if the product walk fails, the other KPIs still render. */}
        <SectionBoundary title="Single-supplier products">
          <Suspense fallback={<div className="astra-dash-kpi astra-dash-skeleton astra-dash-skeleton--kpi" aria-hidden="true" />}>
            <SingleSupplierKpi />
          </Suspense>
        </SectionBoundary>
        <KpiTile
          label="Supply links"
          value={m.totalLinks}
          caption="product and supplier pairs"
          href="/products"
          target="the product list"
        />
      </div>

      <div className="astra-dash-cards">
        <ChartCard
          title="Top companies"
          subtitle="By products supplied, top eight"
          valueLabel="Products"
          summary={leaderSummary(topSuppliers, 'products')}
          data={topSuppliers}
          empty={
            <EmptyState
              size="sm"
              title="No suppliers mapped yet"
              description="Link a supplier to a product and it appears here."
            />
          }
        >
          <MagnitudeBars data={topSuppliers} limit={8} unit="products" />
        </ChartCard>

        <ChartCard
          title="Equipment availability"
          subtitle="Suppliers with each capability, top six"
          valueLabel="Companies"
          summary={leaderSummary(equipment, 'companies')}
          data={equipment}
        >
          <MagnitudeBars data={equipment} limit={6} unit="companies" />
        </ChartCard>

        <ChartCard
          title="Companies by city"
          subtitle="Supplier footprint"
          valueLabel="Companies"
          summary={chartSummary(cities, 'companies')}
          data={cities}
        >
          <MagnitudeBars data={cities} limit={8} />
        </ChartCard>

        <SectionBoundary title="Supply watchlist">
          <Suspense fallback={<div className="astra-dash-skeleton astra-dash-skeleton--card" aria-hidden="true" />}>
            <SupplierWatchlist />
          </Suspense>
        </SectionBoundary>
      </div>
    </WorkspaceGroup>
  );
}
