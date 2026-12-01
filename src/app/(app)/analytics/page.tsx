import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Building2, FlaskConical, Layers, Link2, MapPin, Wrench } from 'lucide-react';
import { PageHeader } from '@/components/page/PageHeader';
import { ChartCard } from '@/components/charts/ChartCard';
import { MagnitudeBars } from '@/components/charts/MagnitudeBars';
import { StatusStack } from '@/components/charts/StatusStack';
import { TrendChart } from '@/components/charts/TrendChart';
import { withCompanyHref, withHref } from '@/components/charts/chart-theme';
import { StatCard, StatGridSkeleton } from '@/components/vbds';
import { loadCompanies, loadDashboard } from '@/app/(app)/dashboard/load';
import { WorkspaceGroup } from '@/app/(app)/dashboard/WorkspaceGroup';
import { TREND_SERIES, chartSummary, statusRows, trendChartRows } from '@/lib/dashboard-view';
import { formatNumber } from '@/lib/format';
import { PRODUCT_NAME } from '@/lib/brand';
import { repo } from '@/server/repo';

export const metadata: Metadata = { title: 'Analytics' };
export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  return (
    <div className="astra-page astra-dash">
      <PageHeader
        title="Analytics"
        subtitle="Portfolio shape, supplier footprint and capability depth across the whole catalogue."
        crumbs={[{ label: PRODUCT_NAME, href: '/dashboard' }, { label: 'Analytics' }]}
      />

      <Suspense fallback={<StatGridSkeleton count={6} />}>
        <AnalyticsBody />
      </Suspense>
    </div>
  );
}

async function AnalyticsBody() {
  const [metrics, coverage, companies] = await Promise.all([
    loadDashboard(),
    repo.equipmentCoverage(),
    loadCompanies(),
  ]);

  const totalStaff = companies.reduce((sum, c) => sum + c.chemicalStaff, 0);
  const totalPhd = companies.reduce((sum, c) => sum + c.phdCount, 0);
  const slugs = new Map(companies.map((c) => [c.id, c.slug] as const));

  /* Every live supplier, not a top slice. The table view lists them all; the chart shows the first ten. */
  const productsPerCompany = withCompanyHref(
    companies.map((c) => ({ key: c.id, label: c.name, value: c.productCount })).sort((a, b) => b.value - a.value),
    slugs,
  );

  const staffByCompany = companies
    .map((c) => ({ key: c.id, label: c.name, value: c.chemicalStaff }))
    .sort((a, b) => b.value - a.value);

  const phdByCompany = companies
    .map((c) => ({ key: c.id, label: c.name, value: c.phdCount }))
    .sort((a, b) => b.value - a.value);

  const byDecade = new Map<string, number>();
  for (const company of companies) {
    const decade = `${Math.floor(company.established / 10) * 10}s`;
    byDecade.set(decade, (byDecade.get(decade) ?? 0) + 1);
  }
  const decadeBuckets = Array.from(byDecade, ([label, value]) => ({ key: label, label, value })).sort((a, b) =>
    a.label.localeCompare(b.label),
  );

  const coverageBuckets = withHref(
    coverage.map((c) => ({ key: c.key, label: c.name, value: c.companies })),
    '/companies?equipment=',
  );
  const statuses = statusRows(metrics.byStatus);
  const applications = withHref(metrics.byApplication, '/products?application=');
  const categories = withHref(metrics.byCategory, '/products?category=');
  const cities = withHref(metrics.byCity, '/companies?location=');
  const trendRows = trendChartRows(metrics.monthlyAdditions);

  return (
    <div className="astra-dash-main">
      <div className="astra-grid astra-grid--stats">
        <StatCard label="Products" value={metrics.totalProducts} icon={<FlaskConical size={16} />} tone="primary" />
        <StatCard label="Companies" value={metrics.totalCompanies} icon={<Building2 size={16} />} tone="secondary" />
        <StatCard
          label="Supply links"
          value={metrics.totalLinks}
          icon={<Link2 size={16} />}
          tone="accent"
          caption={`${metrics.avgCompaniesPerProduct} per product`}
        />
        <StatCard label="Locations" value={metrics.totalLocations} icon={<MapPin size={16} />} tone="info" />
        <StatCard
          label="Chemists"
          value={formatNumber(totalStaff)}
          icon={<Layers size={16} />}
          tone="success"
          caption="across the panel"
        />
        <StatCard
          label="PhDs"
          value={formatNumber(totalPhd)}
          icon={<Wrench size={16} />}
          tone="warning"
          caption={`${Math.round((totalPhd / Math.max(1, totalStaff)) * 100)}% of staff`}
        />
      </div>

      <WorkspaceGroup id="analytics-growth" title="Growth" subtitle="Products and companies added each month, over twelve months.">
        <div className="astra-dash-cards">
          <ChartCard
            className="astra-dash-card--wide"
            title="Catalogue growth"
            subtitle="Products and companies added per month, rolling 12 months"
            valueLabel="Added"
            series={TREND_SERIES}
            summary={`${formatNumber(metrics.productsAddedLast30d)} products added in the last 30 days.`}
            data={trendRows}
            empty={<p className="astra-chart-empty">No additions in the last 12 months</p>}
          >
            <TrendChart data={metrics.monthlyAdditions} height={240} />
          </ChartCard>
        </div>
      </WorkspaceGroup>

      <WorkspaceGroup id="analytics-portfolio" title="Portfolio" subtitle="How the catalogue spreads across applications, lifecycle and chemistry.">
        <div className="astra-dash-cards astra-dash-cards--three">
          <ChartCard
            title="Products by application"
            subtitle="Portfolio concentration"
            valueLabel="Products"
            summary={chartSummary(applications, 'products')}
            data={applications}
          >
            <MagnitudeBars data={applications} limit={10} />
          </ChartCard>

          <ChartCard
            title="Products by status"
            subtitle="Lifecycle composition of the catalogue"
            valueLabel="Products"
            summary={chartSummary(statuses, 'products')}
            data={statuses}
          >
            <StatusStack data={statuses} />
          </ChartCard>

          <ChartCard
            title="Products by category"
            subtitle="Type of chemistry across the catalogue"
            valueLabel="Products"
            data={categories}
          >
            <MagnitudeBars data={categories} limit={10} />
          </ChartCard>
        </div>
      </WorkspaceGroup>

      <WorkspaceGroup id="analytics-suppliers" title="Suppliers" subtitle="Which suppliers carry the catalogue, and where they are.">
        <div className="astra-dash-cards astra-dash-cards--three">
          <ChartCard
            title="Products per company"
            subtitle="Every supplier, most products first"
            valueLabel="Products"
            data={productsPerCompany}
          >
            <MagnitudeBars data={productsPerCompany} limit={10} unit="products" />
          </ChartCard>

          <ChartCard title="Companies by location" subtitle="Geographic footprint" valueLabel="Companies" data={cities}>
            <MagnitudeBars data={cities} limit={10} />
          </ChartCard>

          <ChartCard
            title="Companies by founding decade"
            subtitle="How established the supplier panel is"
            valueLabel="Companies"
            data={decadeBuckets}
          >
            <MagnitudeBars data={decadeBuckets} unit="companies" />
          </ChartCard>
        </div>
      </WorkspaceGroup>

      <WorkspaceGroup id="analytics-capability" title="Capability" subtitle="Equipment, chemists and PhD depth across the supplier panel.">
        <div className="astra-dash-cards astra-dash-cards--three">
          <ChartCard
            title="Equipment availability"
            subtitle="How many companies have each capability"
            valueLabel="Companies"
            data={coverageBuckets}
          >
            <MagnitudeBars data={coverageBuckets} limit={10} unit="companies" />
          </ChartCard>

          <ChartCard
            title="Chemical staff by company"
            subtitle="Relative scale of each partner's chemistry team"
            valueLabel="Staff"
            data={staffByCompany}
          >
            <MagnitudeBars data={staffByCompany} limit={10} unit="staff" />
          </ChartCard>

          <ChartCard
            title="PhD depth by company"
            subtitle="Doctorate-level chemists on staff"
            valueLabel="PhD"
            data={phdByCompany}
          >
            <MagnitudeBars data={phdByCompany} limit={10} unit="PhD" />
          </ChartCard>
        </div>
      </WorkspaceGroup>
    </div>
  );
}
