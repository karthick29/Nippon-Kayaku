import { ChartCard } from '@/components/charts/ChartCard';
import { TrendChart } from '@/components/charts/TrendChart';
import { Button, Card, CardHeader, EmptyState } from '@/components/vbds';
import { TREND_SERIES, companiesHref, productsHref, trendChartRows, trendSummary } from '@/lib/dashboard-view';
import { formatNumber, formatRelative } from '@/lib/format';
import { loadDashboard, loadSlugIndex } from './load';
import { GROUPS } from './groups';
import { ActivityList } from './ActivityList';
import { KpiTile } from './KpiTile';
import { WorkspaceGroup } from './WorkspaceGroup';

/**
 * Group 3: additions over the trend window, and the latest edits.
 * The activity card is for audit:read only, so the rows are not read
 * for any other role.
 */
export async function WhatChanged({ canAudit }: { canAudit: boolean }) {
  const m = await loadDashboard();
  const months = m.monthlyAdditions;
  const trend = trendSummary(months);
  const first = months[0]?.month ?? '';
  const last = months[months.length - 1]?.month ?? '';

  const trendRows = trendChartRows(months);

  const newestChange = canAudit ? m.recentActivity[0] : undefined;
  const newestProduct = m.recentProducts[0];
  const slugs = canAudit ? await loadSlugIndex() : null;

  return (
    <WorkspaceGroup id={GROUPS.changed.id} title={GROUPS.changed.title} subtitle={GROUPS.changed.subtitle}>
      <div className="astra-dash-kpis">
        <KpiTile
          label="Products added"
          value={trend.products}
          caption="last 12 months"
          href={productsHref({ sort: 'createdAt', dir: 'desc' })}
          target="products, newest first"
        />
        <KpiTile
          label="Companies added"
          value={trend.companies}
          caption="last 12 months"
          href={companiesHref({ sort: 'createdAt', dir: 'desc' })}
          target="companies, newest first"
        />
        <KpiTile
          label="Busiest month"
          value={trend.busiest?.month ?? '—'}
          caption={trend.busiest ? `${formatNumber(trend.busiest.total)} additions` : 'No additions yet'}
          href={productsHref({ sort: 'createdAt', dir: 'desc' })}
          target="products, newest first"
        />
        {canAudit ? (
          <KpiTile
            label="Last change"
            value={formatRelative(newestChange?.createdAt)}
            caption={newestChange ? newestChange.actorName : 'None recorded yet'}
            href="/settings/audit"
            target="the audit log"
          />
        ) : (
          <KpiTile
            label="Latest product"
            value={formatRelative(newestProduct?.createdAt)}
            caption={newestProduct ? newestProduct.name : 'None yet'}
            href={productsHref({ sort: 'createdAt', dir: 'desc' })}
            target="products, newest first"
          />
        )}
      </div>

      <div className="astra-dash-cards">
        <ChartCard
          className="astra-dash-card--wide"
          title="Additions over time"
          subtitle="Products and companies added per month, rolling 12 months"
          valueLabel="Added"
          series={TREND_SERIES}
          summary={`${formatNumber(trend.products)} products and ${formatNumber(trend.companies)} companies in the window. Window: ${first} to ${last}.`}
          data={trendRows}
          empty={
            <EmptyState
              size="sm"
              title="No additions in the last 12 months"
              description={`Window: ${first} to ${last}.`}
            />
          }
        >
          <TrendChart data={months} height={220} />
        </ChartCard>

        {slugs && (
          <Card padding="md" className="astra-dash-card astra-dash-card--wide">
            <CardHeader
              title="Recent activity"
              subtitle="Who changed what, most recent first"
              action={
                <Button variant="text" size="sm" href="/settings/audit">
                  Audit log
                </Button>
              }
            />
            <ActivityList entries={m.recentActivity.slice(0, 6)} slugs={slugs} />
          </Card>
        )}
      </div>
    </WorkspaceGroup>
  );
}
