import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EQUIPMENT_MASTER } from '../src/data/masters';
import { withCompanyHref, withHref, statusColor, SERIES } from '../src/components/charts/chart-theme';
import {
  activityHref,
  chartSummary,
  companiesHref,
  equipmentRows,
  leaderSummary,
  noSupplierCount,
  percentOf,
  productsHref,
  singleSupplierCount,
  statusRows,
  supplierLabel,
  supplierWatchlist,
  trendChartRows,
  trendSummary,
  type SupplyRow,
} from '../src/lib/dashboard-view';
import { parseCompanyQuery, parseProductQuery } from '../src/lib/validation';
import type { AuditLog } from '../src/lib/types';

/** Parses a link the way the list page does, so a link the parser refuses fails here. */
function productParams(href: string) {
  const [path, query = ''] = href.split('?');
  assert.equal(path, '/products', `expected a products link, got ${href}`);
  return parseProductQuery(new URLSearchParams(query));
}

function companyParams(href: string) {
  const [path, query = ''] = href.split('?');
  assert.equal(path, '/companies', `expected a companies link, got ${href}`);
  return parseCompanyQuery(new URLSearchParams(query));
}

const supply = (name: string, companyCount: number, slug = name.toLowerCase()): SupplyRow => ({
  id: `id-${slug}`,
  name,
  slug,
  casNumber: '100-00-0',
  status: 'Commercial',
  companyCount,
});

describe('dashboard links are accepted by the list parsers', () => {
  it('product links keep their status, application, category and sort', () => {
    assert.deepEqual(productParams(productsHref({ status: 'Commercial' })).status, ['Commercial']);
    assert.deepEqual(productParams(productsHref({ application: 'app-pharma-agro' })).applicationId, ['app-pharma-agro']);
    assert.deepEqual(productParams(productsHref({ category: 'cat-x' })).categoryId, ['cat-x']);
    const sorted = productParams(productsHref({ sort: 'companyCount', dir: 'asc' }));
    assert.equal(sorted.sort, 'companyCount');
    assert.equal(sorted.dir, 'asc');
    assert.equal(productParams(productsHref({ sort: 'createdAt', dir: 'desc' })).sort, 'createdAt');
  });

  it('company links keep their location, capability and sort', () => {
    const capability = EQUIPMENT_MASTER[0]!.key;
    assert.deepEqual(companyParams(companiesHref({ location: 'loc-x' })).locationId, ['loc-x']);
    assert.deepEqual(companyParams(companiesHref({ equipment: capability })).equipment, [capability]);
    const sorted = companyParams(companiesHref({ sort: 'createdAt', dir: 'desc' }));
    assert.equal(sorted.sort, 'createdAt');
    assert.equal(sorted.dir, 'desc');
  });

  it('a link with no parameters is the bare list', () => {
    assert.equal(productsHref(), '/products');
    assert.equal(companiesHref(), '/companies');
  });

  it('every ids-based bucket href round-trips its key', () => {
    const input: Array<{ key: string; label: string; value: number; href?: string }> = [
      { key: 'app-pharma-agro', label: 'Pharma', value: 1 },
    ];
    const [bucket] = withHref(input, '/products?application=');
    assert.deepEqual(productParams(bucket!.href!).applicationId, ['app-pharma-agro']);
  });
});

describe('statusRows', () => {
  it('lists every status in the fixed order, with zero where a status has no products', () => {
    const rows = statusRows([{ key: 'Pilot', label: 'Pilot', value: 3 }]);
    assert.deepEqual(
      rows.map((r) => [r.key, r.value]),
      [
        ['Commercial', 0],
        ['Development', 0],
        ['Pilot', 3],
        ['Discontinued', 0],
      ],
    );
  });

  it('links each status to its filtered list', () => {
    const rows = statusRows([]);
    assert.deepEqual(productParams(rows[1]!.href!).status, ['Development']);
  });
});

describe('statusColor', () => {
  it('gives a status the same slot whichever other statuses have products', () => {
    assert.equal(statusColor('Commercial'), SERIES[0]);
    assert.equal(statusColor('Development'), SERIES[1]);
    assert.equal(statusColor('Pilot'), SERIES[2]);
    assert.equal(statusColor('Discontinued'), SERIES[3]);
  });

  it('gives an unknown name the neutral fill, never a cycled hue', () => {
    const neutral = statusColor('Retired');
    assert.equal(neutral, 'var(--vbds-text-tertiary)');
    assert.equal(statusColor('toString'), neutral);
  });
});

describe('supplierWatchlist', () => {
  it('keeps products with no supplier or one, no suppliers first, then by name', () => {
    const products = [supply('Zinc oxide', 1), supply('Anisole', 4), supply('Benzene', 0), supply('Acetone', 1)];
    assert.deepEqual(
      supplierWatchlist(products).map((p) => p.name),
      ['Benzene', 'Acetone', 'Zinc oxide'],
    );
  });

  it('caps the list at the limit', () => {
    const products = Array.from({ length: 9 }, (_, i) => supply(`Product ${i}`, 1));
    assert.equal(supplierWatchlist(products, 5).length, 5);
  });

  it('is empty when every product has two or more suppliers', () => {
    assert.deepEqual(supplierWatchlist([supply('A', 2), supply('B', 3)]), []);
  });
});

describe('supplier counts and wording', () => {
  it('counts exactly one supplier and no supplier separately', () => {
    const products = [supply('A', 0), supply('B', 1), supply('C', 1), supply('D', 2)];
    assert.equal(singleSupplierCount(products), 2);
    assert.equal(noSupplierCount(products), 1);
  });

  it('labels a zero supplier count "No supplier", never "0"', () => {
    assert.deepEqual(supplierLabel(0), { text: 'No supplier', severity: 'none' });
    assert.deepEqual(supplierLabel(1), { text: '1 supplier', severity: 'single' });
    assert.deepEqual(supplierLabel(3), { text: '3 suppliers', severity: 'multi' });
  });
});

describe('trendSummary', () => {
  const months = [
    { month: 'Jan', products: 2, companies: 1 },
    { month: 'Feb', products: 0, companies: 0 },
    { month: 'Mar', products: 4, companies: 2 },
  ];

  it('sums each series and finds the busiest month', () => {
    assert.deepEqual(trendSummary(months), { products: 6, companies: 3, busiest: { month: 'Mar', total: 6 } });
  });

  it('gives a tie to the later month', () => {
    const tied = [
      { month: 'Jan', products: 3, companies: 0 },
      { month: 'Feb', products: 1, companies: 2 },
    ];
    assert.equal(trendSummary(tied).busiest?.month, 'Feb');
  });

  it('has no busiest month when nothing was added', () => {
    const quiet = [{ month: 'Jan', products: 0, companies: 0 }];
    assert.deepEqual(trendSummary(quiet), { products: 0, companies: 0, busiest: null });
  });

  it('gives chart rows a value per series and the total as the value', () => {
    const [row] = trendChartRows([{ month: 'Jan', products: 2, companies: 1 }]);
    assert.deepEqual(row, { key: 'Jan', label: 'Jan', value: 3, values: { products: 2, companies: 1 } });
  });
});

describe('activityHref', () => {
  const slugs = {
    products: new Map([['p1', 'phenol']]),
    companies: new Map([['c1', 'acme-supply']]),
  };
  const entry = (over: Partial<AuditLog>): Pick<AuditLog, 'action' | 'entity' | 'entityId'> => ({
    action: 'UPDATE',
    entity: 'product',
    entityId: 'p1',
    ...over,
  });

  it('links a live product and a live company by slug', () => {
    assert.equal(activityHref(entry({}), slugs), '/products/phenol');
    assert.equal(activityHref(entry({ entity: 'company', entityId: 'c1' }), slugs), '/companies/acme-supply');
  });

  it('leaves deletions as plain text, even for a record that was live', () => {
    assert.equal(activityHref(entry({ action: 'DELETE' }), slugs), null);
  });

  it('leaves a record that is no longer live as plain text', () => {
    assert.equal(activityHref(entry({ entityId: 'gone' }), slugs), null);
  });

  it('leaves other entities as plain text', () => {
    assert.equal(activityHref(entry({ entity: 'user', entityId: 'p1' }), slugs), null);
    assert.equal(activityHref(entry({ entity: 'session', entityId: 'p1' }), slugs), null);
  });
});

describe('equipmentRows', () => {
  it('takes the first six capabilities, each linked to the companies that have it', () => {
    const buckets = EQUIPMENT_MASTER.slice(0, 8).map((eq, i) => ({ key: eq.key, label: eq.name, value: 8 - i }));
    const rows = equipmentRows(buckets);
    assert.equal(rows.length, 6);
    assert.equal(companyParams(rows[0]!.href!).equipment?.[0], EQUIPMENT_MASTER[0]!.key);
  });
});

describe('chartSummary and percentOf', () => {
  it('names the total, the groups in use and the largest', () => {
    const text = chartSummary(
      [
        { key: 'a', label: 'Commercial', value: 3 },
        { key: 'b', label: 'Pilot', value: 0 },
        { key: 'c', label: 'Development', value: 1 },
      ],
      'products',
    );
    assert.equal(text, '4 products across 2 groups. Largest: Commercial, 3.');
  });

  it('says so when there is nothing to summarise', () => {
    assert.equal(chartSummary([{ key: 'a', label: 'A', value: 0 }], 'products'), 'No products yet.');
  });

  it('names only the largest row where the rows overlap, never a sum', () => {
    const suppliers = [
      { key: 'c1', label: 'Acme', value: 12 },
      { key: 'c2', label: 'Beta', value: 9 },
    ];
    assert.equal(leaderSummary(suppliers, 'products'), 'Largest: Acme, 12 products.');
    assert.equal(leaderSummary([{ key: 'c3', label: 'Gamma', value: 0 }], 'products'), 'No products yet.');
  });

  it('reads a zero whole as 0 percent', () => {
    assert.equal(percentOf(3, 0), 300);
    assert.equal(percentOf(0, 0), 0);
    assert.equal(percentOf(1, 3), 33);
  });
});

describe('company links use the slug', () => {
  it('links a company bucket to its page, and leaves an unknown company unlinked', () => {
    const slugs = new Map([['c1', 'acme-supply']]);
    const input: Array<{ key: string; label: string; value: number; href?: string }> = [
      { key: 'c1', label: 'Acme', value: 4 },
      { key: 'c2', label: 'Gone', value: 2 },
    ];
    const [known, unknown] = withCompanyHref(input, slugs);
    assert.equal(known!.href, '/companies/acme-supply');
    assert.equal(unknown!.href, undefined);
  });
});
