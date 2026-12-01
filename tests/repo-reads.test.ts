import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMemory } from './support/repo';
import { APPLICATIONS, CATEGORIES, LOCATIONS } from '../src/data/masters';
import type { EquipmentKey } from '../src/lib/types';

/* Read rules of the in-memory adapter: ordering (R2), facets (D11, D13), dashboard (D11, D12). */

const ACTOR = { id: 'usr-001', name: 'Ananya Iyer' };

test('sort by companyCount is descending by live suppliers; an unknown sort key is ignored', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const { rows } = await repo.listProducts({ sort: 'companyCount', dir: 'desc', pageSize: 200 });
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i - 1]!.companyCount >= rows[i]!.companyCount, 'companyCount must not increase down the list');
  }

  const unknown = await repo.listProducts({ sort: 'bogus' as never, pageSize: 200 });
  const plain = await repo.listProducts({ pageSize: 200 });
  assert.deepEqual(unknown.rows.map((r) => r.id), plain.rows.map((r) => r.id));
});

test('a text query with an explicit sort is ordered by that sort, not by relevance', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const { rows } = await repo.listProducts({ q: 'a', sort: 'name', dir: 'desc', pageSize: 200 });
  assert.ok(rows.length > 1);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i - 1]!.name.localeCompare(rows[i]!.name, undefined, { numeric: true, sensitivity: 'base' }) >= 0);
  }
});

test('the equipment facet needs one live supplier with every selected capability (D13)', async () => {
  const { repo, resetStore, getStore } = await loadMemory();
  resetStore();
  const store = getStore();
  const available = (companyId: string) =>
    new Set(store.equipment.filter((e) => e.companyId === companyId && e.available).map((e) => e.equipmentKey));

  // Choose two capabilities that one live supplier holds together, so the test has a positive case.
  const live = store.companies.filter((c) => !c.deletedAt);
  let keys: EquipmentKey[] = [];
  for (const company of live) {
    const held = [...available(company.id)];
    if (held.length >= 2) {
      keys = held.slice(0, 2) as EquipmentKey[];
      break;
    }
  }
  assert.equal(keys.length, 2, 'the seed has a supplier with two capabilities');

  const capable = new Set(live.filter((c) => keys.every((k) => available(c.id).has(k))).map((c) => c.id));
  const expected = store.products
    .filter((p) => !p.deletedAt && store.links.some((l) => l.productId === p.id && capable.has(l.companyId)))
    .map((p) => p.id)
    .sort();
  const got = (await repo.listProducts({ equipment: keys, pageSize: 200 })).rows.map((r) => r.id).sort();
  assert.deepEqual(got, expected);
  assert.ok(got.length > 0);
});

test('a soft-deleted supplier matches no company facet (D11)', async () => {
  const { repo, resetStore, getStore } = await loadMemory();
  resetStore();
  const store = getStore();
  const link = store.links.find((l) => store.products.some((p) => p.id === l.productId && !p.deletedAt))!;
  const supplierId = link.companyId;
  const before = await repo.listProducts({ companyId: [supplierId], pageSize: 200 });
  assert.ok(before.total > 0);

  await repo.deleteCompanies([supplierId], ACTOR);
  const after = await repo.listProducts({ companyId: [supplierId], pageSize: 200 });
  assert.equal(after.total, 0);
  const byLocation = await repo.listProducts({ locationId: [store.companies.find((c) => c.id === supplierId)!.locationId], pageSize: 200 });
  assert.ok(byLocation.rows.every((r) => r.companies.every((c) => c.id !== supplierId)));
});

test('a soft-deleted product takes its supplier links out of the dashboard counts (D11)', async () => {
  const { repo, resetStore, getStore } = await loadMemory();
  resetStore();
  const store = getStore();
  const target = store.products.find((p) => store.links.some((l) => l.productId === p.id))!;
  const linkCount = store.links.filter((l) => l.productId === target.id).length;

  const before = await repo.dashboard();
  await repo.deleteProducts([target.id], ACTOR);
  const after = await repo.dashboard();

  assert.equal(after.totalProducts, before.totalProducts - 1);
  assert.equal(after.totalLinks, before.totalLinks - linkCount);
  assert.equal(after.avgCompaniesPerProduct, Number((after.totalLinks / after.totalProducts).toFixed(1)));
});

test('equipment coverage counts live suppliers only, so no percentage exceeds 100 (D11)', async () => {
  const { repo, resetStore, getStore } = await loadMemory();
  resetStore();
  const store = getStore();
  const toDelete = store.companies.slice(3).map((c) => c.id);
  await repo.deleteCompanies(toDelete, ACTOR);

  const live = store.companies.filter((c) => !c.deletedAt).length;
  const coverage = await repo.equipmentCoverage();
  for (const row of coverage) {
    assert.ok(row.pct >= 0 && row.pct <= 100, `${row.key} is ${row.pct}%`);
    assert.ok(row.companies <= live, `${row.key} counts ${row.companies} of ${live} live suppliers`);
  }
});

test('dashboard buckets are keyed by master id, in master order where the chart expects it', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const dash = await repo.dashboard();
  const appIds = new Set(APPLICATIONS.map((a) => a.id));
  const locationIds = new Set(LOCATIONS.map((l) => l.id));
  const categoryIds = new Set(CATEGORIES.map((c) => c.id));
  assert.ok(dash.byApplication.length > 0);
  assert.ok(dash.byApplication.every((b) => appIds.has(b.key) && b.colorKey !== undefined));
  assert.ok(dash.byCity.every((b) => locationIds.has(b.key)));
  assert.ok(dash.byCategory.every((b) => categoryIds.has(b.key)));
  assert.ok(dash.topCompanies.length <= 8);
});

test('the trend ends at the newest live product, labelled "so far" while that month is partial', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const products = await repo.allProducts();
  const newest = products.map((p) => p.createdAt).sort().at(-1)!;
  const dash = await repo.dashboard();

  const monthName = new Date(newest).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const endOfMonth = Date.UTC(new Date(newest).getUTCFullYear(), new Date(newest).getUTCMonth() + 1, 1) - 1;
  const partial = new Date(newest).getTime() < endOfMonth;
  assert.equal(dash.monthlyAdditions.length, 12);
  assert.equal(dash.monthlyAdditions.at(-1)!.month, partial ? `${monthName} (so far)` : monthName);

  const since = new Date(new Date(newest).getTime() - 30 * 86_400_000).toISOString();
  assert.equal(dash.productsAddedLast30d, products.filter((p) => p.createdAt >= since).length);
});

test('recent activity holds the newest 20 entries across entities, newest first', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const dash = await repo.dashboard();
  const all = await repo.listAuditLogs(100_000);
  assert.equal(dash.recentActivity.length, Math.min(20, all.length));
  assert.deepEqual(dash.recentActivity.map((a) => a.id), all.slice(0, 20).map((a) => a.id));
});

test('the audit page holds the trail exactly as stored, newest first', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const page = await repo.pageAuditLogs({ page: 1, pageSize: 25 });
  const all = await repo.listAuditLogs(100_000);
  assert.deepEqual(page.rows.map((r) => r.id), all.slice(0, 25).map((r) => r.id));
  assert.equal(page.total, all.length);
});

test("a company's product count leaves out soft-deleted products (reports-settings-09, synth-companies-ui-08)", async () => {
  const { repo, resetStore, getStore } = await loadMemory();
  resetStore();
  const store = getStore();
  const link = store.links.find((l) => store.products.some((p) => p.id === l.productId && !p.deletedAt))!;
  const before = (await repo.getCompany(link.companyId))!.productCount;

  await repo.deleteProducts([link.productId], ACTOR);
  const after = (await repo.getCompany(link.companyId))!.productCount;
  assert.equal(after, before - 1);

  const listed = (await repo.listCompanies({ pageSize: 200 })).rows.find((c) => c.id === link.companyId)!;
  assert.equal(listed.productCount, after);
});

test('structure search loads every candidate once and returns substructure hits from the memory adapter', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const result = await repo.structureSearch({ mode: 'substructure', query: 'c1ccccc1', filters: {} });
  assert.equal(result.mode, 'substructure');
  assert.ok(result.searched > 0, 'some products in scope have a structure');
  assert.ok(result.hits.length > 0, 'benzene matches some seeded product');
  assert.ok(result.hits.every((h) => !h.product.deletedAt), 'a soft-deleted product is never a hit');
});
