import { APPLICATIONS, CATEGORIES, EQUIPMENT_MASTER, LOCATIONS } from '@/data/masters';
import type {
  AuditLog,
  DashboardMetrics,
  EquipmentKey,
  ProductRow,
  ProductStatus,
} from '@/lib/types';
import { bySlug } from './lists';
import { trendWindow } from './window';

/* ════════════════════════════════════════════════════════════════════
   Dashboard and equipment coverage, computed once for both adapters.

   Each adapter supplies plain rows: the memory adapter from the store,
   the Prisma adapter from narrow selects. Everything that decides a number
   lives here: live-only products, companies and links, distinct companies
   per capability, buckets keyed by master id in master order, and the
   trend window (decision D12).
   ════════════════════════════════════════════════════════════════════ */

export interface MetricProduct {
  id: string;
  slug: string;
  status: ProductStatus;
  applicationId: string;
  categoryId: string;
  createdAt: string;
}

export interface MetricCompany {
  id: string;
  slug: string;
  name: string;
  locationId: string;
  createdAt: string;
}

export interface MetricLink {
  productId: string;
  companyId: string;
}

export interface MetricEquipment {
  companyId: string;
  equipmentKey: EquipmentKey;
  available: boolean;
}

export interface MetricsInput {
  /** Live (not soft-deleted) products. */
  products: MetricProduct[];
  /** Live companies. */
  companies: MetricCompany[];
  /** Product-company links. Links with a product or company that is not live are ignored. */
  links: MetricLink[];
  /** Capability rows. Rows for companies that are not live are ignored. */
  equipment: MetricEquipment[];
  /** Newest live products with their supplier chips, newest first (see recentProductIds). */
  recentProducts: ProductRow[];
  /** Audit rows of every entity, newest first. */
  auditLogs: AuditLog[];
}

const RECENT_PRODUCT_COUNT = 6;
const RECENT_ACTIVITY_COUNT = 20;
const TOP_COMPANY_COUNT = 8;
const STATUS_ORDER: ProductStatus[] = ['Commercial', 'Development', 'Pilot', 'Discontinued'];

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Ids of the newest products: createdAt descending, slug as the tie-break. */
export function recentProductIds(products: MetricProduct[], count = RECENT_PRODUCT_COUNT): string[] {
  return [...products]
    .sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.slug, b.slug))
    .slice(0, count)
    .map((p) => p.id);
}

function countBy<T>(items: T[], key: (item: T) => string | undefined): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** Distinct live companies that have each capability available. */
function capableCompanies(equipment: MetricEquipment[], companyIds: Set<string>): Map<EquipmentKey, Set<string>> {
  const byKey = new Map<EquipmentKey, Set<string>>();
  for (const row of equipment) {
    if (!row.available || !companyIds.has(row.companyId)) continue;
    const set = byKey.get(row.equipmentKey) ?? new Set<string>();
    set.add(row.companyId);
    byKey.set(row.equipmentKey, set);
  }
  return byKey;
}

function newestCreatedAt(products: MetricProduct[]): string | undefined {
  let newest: string | undefined;
  for (const product of products) {
    if (!newest || product.createdAt > newest) newest = product.createdAt;
  }
  return newest;
}

export function buildDashboard(input: MetricsInput): DashboardMetrics {
  const { products, companies } = input;
  const productIds = new Set(products.map((p) => p.id));
  const companyIds = new Set(companies.map((c) => c.id));
  const liveLinks = input.links.filter((l) => productIds.has(l.productId) && companyIds.has(l.companyId));
  const linksByCompany = countBy(liveLinks, (l) => l.companyId);
  const capable = capableCompanies(input.equipment, companyIds);
  const window = trendWindow(newestCreatedAt(products));

  const statusCounts = countBy(products, (p) => p.status);
  const applicationCounts = countBy(products, (p) => p.applicationId);
  const categoryCounts = countBy(products, (p) => p.categoryId);
  const locationCounts = countBy(companies, (c) => c.locationId);

  const byApplication = APPLICATIONS.map((a) => ({
    key: a.id,
    label: a.name,
    value: applicationCounts.get(a.id) ?? 0,
    colorKey: a.colorKey,
  }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value);

  const byStatus = STATUS_ORDER.map((s) => ({ key: s, label: s, value: statusCounts.get(s) ?? 0 })).filter(
    (b) => b.value > 0,
  );

  const byCity = LOCATIONS.map((l) => ({ key: l.id, label: l.name, value: locationCounts.get(l.id) ?? 0 }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value);

  const byCategory = CATEGORIES.map((c) => ({ key: c.id, label: c.name, value: categoryCounts.get(c.id) ?? 0 })).filter(
    (b) => b.value > 0,
  );

  const topCompanies = [...companies]
    .sort(bySlug)
    .map((c) => ({ key: c.id, label: c.name, value: linksByCompany.get(c.id) ?? 0 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_COMPANY_COUNT);

  const equipmentAvailability = EQUIPMENT_MASTER.map((eq) => ({
    key: eq.key,
    label: eq.name,
    value: capable.get(eq.key)?.size ?? 0,
  })).sort((a, b) => b.value - a.value);

  const monthlyAdditions = window.months.map((m) => ({
    month: m.label,
    products: products.filter((p) => p.createdAt.startsWith(m.key)).length,
    companies: companies.filter((c) => c.createdAt.startsWith(m.key)).length,
  }));

  return {
    totalProducts: products.length,
    commercialProducts: statusCounts.get('Commercial') ?? 0,
    developmentProducts: statusCounts.get('Development') ?? 0,
    pilotProducts: statusCounts.get('Pilot') ?? 0,
    totalCompanies: companies.length,
    totalLocations: byCity.length,
    totalApplications: byApplication.length,
    totalLinks: liveLinks.length,
    avgCompaniesPerProduct: products.length ? Number((liveLinks.length / products.length).toFixed(1)) : 0,
    productsAddedLast30d: products.filter((p) => p.createdAt >= window.since).length,
    byApplication,
    byStatus,
    byCity,
    byCategory,
    topCompanies,
    equipmentAvailability,
    monthlyAdditions,
    recentProducts: input.recentProducts.slice(0, RECENT_PRODUCT_COUNT),
    recentActivity: [...input.auditLogs]
      .sort((a, b) => compareText(b.createdAt, a.createdAt))
      .slice(0, RECENT_ACTIVITY_COUNT),
  };
}

/** Share of live companies with each capability available. The numerator never exceeds the denominator. */
export function buildEquipmentCoverage(
  companies: MetricCompany[],
  equipment: MetricEquipment[],
): Array<{ key: EquipmentKey; name: string; companies: number; pct: number }> {
  const companyIds = new Set(companies.map((c) => c.id));
  const capable = capableCompanies(equipment, companyIds);
  const total = companies.length || 1;
  return EQUIPMENT_MASTER.map((eq) => {
    const count = capable.get(eq.key)?.size ?? 0;
    return { key: eq.key, name: eq.name, companies: count, pct: Math.round((count / total) * 100) };
  }).sort((a, b) => b.companies - a.companies);
}
