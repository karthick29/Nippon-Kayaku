import 'server-only';
import type {
  AuditLog,
  Company,
  CompanyEquipment,
  CompanyQuery,
  CompanyRow,
  DashboardMetrics,
  DocumentRecord,
  EquipmentKey,
  Paginated,
  Product,
  ProductCompanyRow,
  ProductQuery,
  ProductRow,
  ProductSummary,
  RouteInput,
  SearchHit,
  StructureQuery,
  StructureSearchResult,
  SynthesisRoute,
  SynthesisRouteView,
  User,
  WhereUsedEntry,
} from '@/lib/types';
import { routeEdges, traceConsumers, type RouteEdge } from '@/lib/synthesis';
import { assertRouteWritable, routeChanges } from '@/server/synthesis';
import { runStructureSearch } from '@/server/chem/structure-search';
import { bestMatch, scoreCas, scoreMatch } from '@/lib/search-core';
import { slugify, uniqueSlug } from '@/lib/slug';
import {
  APPLICATIONS,
  APPLICATION_BY_ID,
  CATEGORY_BY_ID,
  EQUIPMENT_MASTER,
  LOCATIONS,
  LOCATION_BY_ID,
} from '@/data/masters';
import { getStore } from './store';
import type {
  Actor,
  BulkProductPatch,
  CompanyInput,
  ProductInput,
  ProductPatch,
  Repository,
  RouteWriteInput,
} from './contract';
import { bySlug, compareValues, finishCompanyList, finishProductList, pageCountFor, pageWindow } from './lists';
import { buildDashboard, buildEquipmentCoverage, recentProductIds } from './metrics';
import {
  assertCasAvailable,
  assertCompanyRefs,
  assertProductRefs,
  casIssues,
  linkProductCodes,
  noteChange,
  productRefIssues,
  ruleIssue,
  sameValue,
  storedProductValues,
  throwIssues,
  type CasLookup,
  type FieldChanges,
  type LocationLookup,
  type ProductRefLookup,
  type RuleIssues,
} from './rules';

/* ════════════════════════════════════════════════════════════════════
   In-memory repository adapter.

   Implements the full Repository contract against the process-local
   store. Filtering here; ordering, ranking and paging in ./lists; the
   dashboard in ./metrics; write rules in ./rules. The PostgreSQL adapter
   uses the same shared modules, so the UI cannot tell them apart.
   ════════════════════════════════════════════════════════════════════ */

const ALL_EQUIPMENT_KEYS = EQUIPMENT_MASTER.map((e) => e.key);

function nowIso(): string {
  return new Date().toISOString();
}

function live<T extends { deletedAt?: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => !r.deletedAt);
}

/* ── Row builders ───────────────────────────────────────────────── */

function toProductRow(product: Product): ProductRow {
  const store = getStore();
  const companyIds = new Set(store.links.filter((l) => l.productId === product.id).map((l) => l.companyId));
  const companies = live(store.companies)
    .filter((c) => companyIds.has(c.id))
    .sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b))
    .map((c) => ({ id: c.id, name: c.name, slug: c.slug, locationName: c.locationName }));

  return { ...product, companyCount: companies.length, companies };
}

function toCompanyRow(company: Company): CompanyRow {
  const store = getStore();
  const liveProductIds = new Set(live(store.products).map((p) => p.id));
  const productCount = new Set(
    store.links.filter((l) => l.companyId === company.id && liveProductIds.has(l.productId)).map((l) => l.productId),
  ).size;
  const equipmentCount = store.equipment.filter((e) => e.companyId === company.id && e.available).length;
  return { ...company, productCount, equipmentCount };
}

/** Company IDs that have every requested capability available. */
function companyIdsWithEquipment(keys: EquipmentKey[]): Set<string> {
  const store = getStore();
  const result = new Set<string>();
  for (const company of live(store.companies)) {
    const has = keys.every((k) =>
      store.equipment.some((e) => e.companyId === company.id && e.equipmentKey === k && e.available),
    );
    if (has) result.add(company.id);
  }
  return result;
}

/* ── Synthesis helpers ──────────────────────────────────────────── */

function toSummary(product: Product): ProductSummary {
  const store = getStore();
  const companyIds = new Set(store.links.filter((l) => l.productId === product.id).map((l) => l.companyId));
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    casNumber: product.casNumber,
    smiles: product.smiles,
    status: product.status,
    companyCount: live(store.companies).filter((c) => companyIds.has(c.id)).length,
    deleted: Boolean(product.deletedAt),
  };
}

function toRouteView(route: SynthesisRoute): SynthesisRouteView {
  const store = getStore();
  return {
    ...route,
    inputs: [...route.inputs]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((input) => {
        // Deleted products still resolve: the route recorded them, and the UI flags it.
        const product = input.productId ? store.products.find((p) => p.id === input.productId) : undefined;
        return product ? { ...input, product: toSummary(product) } : { ...input };
      }),
  };
}

function toRouteInputs(routeId: string, inputs: RouteWriteInput['inputs']): RouteInput[] {
  return inputs.map((input, index) => ({ ...input, id: `${routeId}-in-${index + 1}`, routeId, sortOrder: index }));
}

const byPreferenceThenName = (a: SynthesisRoute, b: SynthesisRoute) =>
  Number(b.isPreferred) - Number(a.isPreferred) || compareValues(a.name, b.name);

function activeProductName(id: string): string | undefined {
  return getStore().products.find((p) => p.id === id && !p.deletedAt)?.name;
}

function anyProductName(id: string): string | undefined {
  return getStore().products.find((p) => p.id === id)?.name;
}

/**
 * Routes as graph edges. Soft-deleted routes, outputs and inputs are left out
 * (decision D11), and so is `excludeRouteId` (the route being edited).
 */
function liveEdges(excludeRouteId?: string): RouteEdge[] {
  const store = getStore();
  const liveProductIds = new Set(live(store.products).map((p) => p.id));
  return routeEdges(
    live(store.routes)
      .filter((r) => r.id !== excludeRouteId && liveProductIds.has(r.productId))
      .map((r) => ({ ...r, inputs: r.inputs.filter((i) => !i.productId || liveProductIds.has(i.productId)) })),
  );
}

/* ── Write-rule lookups over the store ──────────────────────────── */

const productRefs: ProductRefLookup = {
  hasApplication: async (id) => APPLICATION_BY_ID.has(id),
  hasCategory: async (id) => CATEGORY_BY_ID.has(id),
  hasLiveCompany: async (id) => live(getStore().companies).some((c) => c.id === id),
};

const locationRefs: LocationLookup = {
  hasLocation: async (id) => LOCATION_BY_ID.has(id),
};

const casRefs: CasLookup = {
  activeHolder: async (casNumber, exceptId) =>
    live(getStore().products).find((p) => p.casNumber === casNumber && p.id !== exceptId)?.name ?? null,
};

/**
 * Applies a patch to a stored product and returns the field diff. An empty
 * value clears a clearable field; an absent key leaves it alone.
 */
function applyProductPatch(product: Product, patch: ProductPatch): FieldChanges {
  const changes: FieldChanges = {};
  const assign = (key: keyof Product, next: unknown, clearable: boolean) => {
    if (next === undefined || (next === null && !clearable)) return;
    const value = clearable && (next === null || next === '') ? undefined : next;
    if (sameValue(product[key], value)) return;
    noteChange(changes, key, product[key], value);
    (product as unknown as Record<string, unknown>)[key] = value;
  };

  assign('name', patch.name, false);
  assign('shortName', patch.shortName, true);
  assign('casNumber', patch.casNumber, false);
  assign('smiles', patch.smiles, true);
  assign('inchiKey', patch.inchiKey, true);
  assign('molecularFormula', patch.molecularFormula, true);
  assign('molecularWeight', patch.molecularWeight, true);
  assign('description', patch.description, true);
  assign('status', patch.status, false);
  assign('synonyms', patch.synonyms, false);

  if (patch.applicationId !== undefined) {
    assign('applicationId', patch.applicationId, false);
    product.applicationName = APPLICATION_BY_ID.get(patch.applicationId)?.name ?? product.applicationName;
  }
  if (patch.categoryId !== undefined) {
    assign('categoryId', patch.categoryId, false);
    product.categoryName = CATEGORY_BY_ID.get(patch.categoryId)?.name ?? product.categoryName;
  }
  return changes;
}

/** Live products that pass the list facets, before ordering and paging. */
function productRows(query: ProductQuery): ProductRow[] {
  const store = getStore();
  let rows = live(store.products).map(toProductRow);

  if (query.status?.length) rows = rows.filter((r) => query.status!.includes(r.status));
  if (query.applicationId?.length) rows = rows.filter((r) => query.applicationId!.includes(r.applicationId));
  if (query.categoryId?.length) rows = rows.filter((r) => query.categoryId!.includes(r.categoryId));

  if (query.companyId?.length) {
    rows = rows.filter((r) => r.companies.some((c) => query.companyId!.includes(c.id)));
  }

  if (query.locationId?.length) {
    const locationNames = new Set(
      query.locationId.map((id) => LOCATION_BY_ID.get(id)?.name).filter(Boolean) as string[],
    );
    rows = rows.filter((r) => r.companies.some((c) => locationNames.has(c.locationName)));
  }

  if (query.equipment?.length) {
    const capable = companyIdsWithEquipment(query.equipment);
    rows = rows.filter((r) => r.companies.some((c) => capable.has(c.id)));
  }

  return rows;
}

/** Live companies that pass the list facets, before ordering and paging. */
function companyRows(query: CompanyQuery): CompanyRow[] {
  const store = getStore();
  let rows = live(store.companies).map(toCompanyRow);

  if (query.locationId?.length) rows = rows.filter((r) => query.locationId!.includes(r.locationId));
  if (query.minStaff) rows = rows.filter((r) => r.chemicalStaff >= query.minStaff!);
  if (query.equipment?.length) {
    const capable = companyIdsWithEquipment(query.equipment);
    rows = rows.filter((r) => capable.has(r.id));
  }

  return rows;
}

/**
 * Writes one product whose checks have passed, with the slug those checks
 * allocated. Shared by createProduct and createProducts.
 */
async function insertProduct(input: ProductInput, actor: Actor, slug: string): Promise<ProductRow> {
  const store = getStore();
  const id = `prd-${String(store.products.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`;
  const timestamp = nowIso();

  const product: Product = {
    id,
    name: input.name,
    shortName: input.shortName || undefined,
    slug,
    casNumber: input.casNumber,
    smiles: input.smiles || undefined,
    inchiKey: input.inchiKey || undefined,
    molecularFormula: input.molecularFormula || undefined,
    molecularWeight: input.molecularWeight ?? undefined,
    applicationId: input.applicationId,
    applicationName: APPLICATION_BY_ID.get(input.applicationId)?.name ?? '',
    categoryId: input.categoryId,
    categoryName: CATEGORY_BY_ID.get(input.categoryId)?.name ?? '',
    status: input.status,
    description: input.description || undefined,
    synonyms: input.synonyms ?? [],
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  };

  store.products.unshift(product);

  (input.companies ?? []).forEach((c, i) => {
    store.links.push({
      id: `lnk-${id}-${i}`,
      productId: id,
      companyId: c.companyId,
      productCodes: linkProductCodes(c.productCodes, i),
      strength: c.strength || undefined,
      presentation: c.presentation || undefined,
      remarks: c.remarks || undefined,
      capital: store.companies.find((co) => co.id === c.companyId)?.capital,
      status: input.status,
      createdAt: timestamp,
    });
  });

  await memoryRepo.recordAudit({
    action: 'CREATE',
    entity: 'product',
    entityId: id,
    entityLabel: product.name,
    actorId: actor.id,
    actorName: actor.name,
    summary: `${actor.name} added product ${product.name}`,
  });

  return toProductRow(product);
}

/* ── Repository ─────────────────────────────────────────────────── */

/** Signed-out sessions, kept on globalThis like the store, so a hot reload does not sign anyone back in. */
function revokedSessions(): Map<string, number> {
  const globals = globalThis as typeof globalThis & { __astraRevokedSessions?: Map<string, number> };
  globals.__astraRevokedSessions ??= new Map();
  return globals.__astraRevokedSessions;
}

export const memoryRepo: Repository = {
  /* ── Products ─────────────────────────────────────────────────── */

  async listProducts(query: ProductQuery): Promise<Paginated<ProductRow>> {
    return finishProductList(productRows(query), query);
  },

  async getProduct(idOrSlug: string): Promise<ProductRow | null> {
    const store = getStore();
    const product = live(store.products).find((p) => p.id === idOrSlug || p.slug === idOrSlug);
    return product ? toProductRow(product) : null;
  },

  async getProductCompanies(productId: string): Promise<ProductCompanyRow[]> {
    const store = getStore();
    const links = store.links.filter((l) => l.productId === productId);
    const rows: ProductCompanyRow[] = [];

    for (const link of links) {
      const company = store.companies.find((c) => c.id === link.companyId && !c.deletedAt);
      if (!company) continue; // company soft-deleted — drop the row, keep the link

      const equipment = {} as Record<EquipmentKey, CompanyEquipment | undefined>;
      for (const key of ALL_EQUIPMENT_KEYS) {
        equipment[key] = store.equipment.find((e) => e.companyId === company.id && e.equipmentKey === key);
      }

      rows.push({
        linkId: link.id,
        company,
        equipment,
        productCodes: link.productCodes,
        strength: link.strength,
        presentation: link.presentation,
        capital: link.capital,
        remarks: link.remarks,
        status: link.status,
      });
    }

    return rows.sort((a, b) => compareValues(a.company.name, b.company.name) || bySlug(a.company, b.company));
  },

  async createProduct(input: ProductInput, actor: Actor): Promise<ProductRow> {
    const store = getStore();
    throwIssues([...(await productRefIssues(productRefs, input)), ...(await casIssues(casRefs, input.casNumber))]);
    const slug = uniqueSlug(slugify(input.name, 'product'), (s) => store.products.some((p) => p.slug === s));
    return insertProduct(input, actor, slug);
  },

  async createProducts(rows: ProductInput[], actor: Actor): Promise<ProductRow[]> {
    const store = getStore();
    // Every row is checked before the first write. A failing batch writes nothing and throws one
    // ZodError with an issue per failing field; each issue path starts with the row index.
    const issues: RuleIssues = [];
    const holderInBatch = new Map<string, string>();
    const plannedSlugs = new Set<string>();
    const slugs: string[] = [];
    for (const [index, input] of rows.entries()) {
      issues.push(...(await productRefIssues(productRefs, input, [index])));
      issues.push(...(await casIssues(casRefs, input.casNumber, undefined, [index])));
      const earlier = holderInBatch.get(input.casNumber);
      if (earlier !== undefined) {
        issues.push(ruleIssue([index, 'casNumber'], `CAS number ${input.casNumber} is also used by ${earlier} in this batch`));
      } else {
        holderInBatch.set(input.casNumber, input.name);
      }
      const slug = uniqueSlug(
        slugify(input.name, 'product'),
        (s) => store.products.some((p) => p.slug === s) || plannedSlugs.has(s),
      );
      plannedSlugs.add(slug);
      slugs.push(slug);
    }
    throwIssues(issues);

    const created: ProductRow[] = [];
    for (const [index, input] of rows.entries()) {
      created.push(await insertProduct(input, actor, slugs[index]!));
    }
    return created;
  },

  async updateProduct(id: string, input: ProductPatch, actor: Actor): Promise<ProductRow | null> {
    const store = getStore();
    const product = store.products.find((p) => p.id === id && !p.deletedAt);
    if (!product) return null;
    await assertProductRefs(productRefs, input);
    await assertCasAvailable(casRefs, input.casNumber, id);

    const changes = applyProductPatch(product, input);
    product.updatedAt = nowIso();

    await memoryRepo.recordAudit({
      action: 'UPDATE',
      entity: 'product',
      entityId: id,
      entityLabel: product.name,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} updated product ${product.name}`,
      changes: Object.keys(changes).length ? changes : undefined,
    });

    return toProductRow(product);
  },

  async updateProducts(ids: string[], input: BulkProductPatch, actor: Actor): Promise<{ changed: number }> {
    const store = getStore();
    await assertProductRefs(productRefs, { applicationId: input.applicationId, categoryId: input.categoryId });

    const targets = [...new Set(ids)]
      .map((id) => store.products.find((p) => p.id === id && !p.deletedAt))
      .filter((p): p is Product => Boolean(p));

    // Every check has passed. Each target's stored values are compared before and after the
    // patch, and only rows whose values changed are written and counted.
    const before = targets.map((product) => JSON.stringify(storedProductValues(product)));
    const diffs = targets.map((product) => applyProductPatch(product, input));

    const writes: Array<{ product: Product; changes: FieldChanges }> = [];
    targets.forEach((product, i) => {
      if (JSON.stringify(storedProductValues(product)) === before[i]) return;
      product.updatedAt = nowIso();
      writes.push({ product, changes: diffs[i]! });
    });

    for (const { product, changes } of writes) {
      await memoryRepo.recordAudit({
        action: 'UPDATE',
        entity: 'product',
        entityId: product.id,
        entityLabel: product.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} updated product ${product.name}`,
        changes: Object.keys(changes).length ? changes : undefined,
      });
    }

    return { changed: writes.length };
  },

  async deleteProducts(ids: string[], actor: Actor): Promise<number> {
    const store = getStore();
    let count = 0;

    for (const id of ids) {
      const product = store.products.find((p) => p.id === id && !p.deletedAt);
      if (!product) continue;
      product.deletedAt = nowIso(); // soft delete — recoverable, audit-visible
      count += 1;

      await memoryRepo.recordAudit({
        action: 'DELETE',
        entity: 'product',
        entityId: id,
        entityLabel: product.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} deleted product ${product.name}`,
      });
    }

    return count;
  },

  /* ── Companies ────────────────────────────────────────────────── */

  async listCompanies(query: CompanyQuery): Promise<Paginated<CompanyRow>> {
    return finishCompanyList(companyRows(query), query);
  },

  async getCompany(idOrSlug: string): Promise<CompanyRow | null> {
    const store = getStore();
    const company = live(store.companies).find((c) => c.id === idOrSlug || c.slug === idOrSlug);
    return company ? toCompanyRow(company) : null;
  },

  async getCompanyEquipment(companyId: string): Promise<CompanyEquipment[]> {
    const store = getStore();
    const order = new Map(EQUIPMENT_MASTER.map((e, i) => [e.key, i]));
    return store.equipment
      .filter((e) => e.companyId === companyId)
      .sort((a, b) => (order.get(a.equipmentKey) ?? 99) - (order.get(b.equipmentKey) ?? 99));
  },

  async getCompanyProducts(companyId: string): Promise<ProductRow[]> {
    const store = getStore();
    const productIds = new Set(store.links.filter((l) => l.companyId === companyId).map((l) => l.productId));
    return live(store.products)
      .filter((p) => productIds.has(p.id))
      .map(toProductRow)
      .sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },

  async createCompany(input: CompanyInput, actor: Actor): Promise<CompanyRow> {
    const store = getStore();
    await assertCompanyRefs(locationRefs, input);

    const id = `cmp-${String(store.companies.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`;
    const timestamp = nowIso();

    const company: Company = {
      id,
      name: input.name,
      shortName: input.shortName || undefined,
      slug: uniqueSlug(slugify(input.name, 'company'), (s) => store.companies.some((c) => c.slug === s)),
      locationId: input.locationId,
      locationName: LOCATION_BY_ID.get(input.locationId)?.name ?? '',
      chemicalStaff: input.chemicalStaff,
      phdCount: input.phdCount,
      established: input.established,
      capital: input.capital || undefined,
      strength: input.strength || undefined,
      presentation: input.presentation || undefined,
      remarks: input.remarks || undefined,
      website: input.website || undefined,
      contactEmail: input.contactEmail || undefined,
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
    };

    store.companies.push(company);

    // Seed an empty capability row per equipment type so the Equipment
    // tab renders a complete, editable matrix from day one.
    for (const eq of EQUIPMENT_MASTER) {
      store.equipment.push({
        id: `${id}-${eq.key}`,
        companyId: id,
        equipmentKey: eq.key,
        available: false,
      });
    }

    await memoryRepo.recordAudit({
      action: 'CREATE',
      entity: 'company',
      entityId: id,
      entityLabel: company.name,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} added company ${company.name}`,
    });

    return toCompanyRow(company);
  },

  async updateCompany(id: string, input: Partial<CompanyInput>, actor: Actor): Promise<CompanyRow | null> {
    const store = getStore();
    const company = store.companies.find((c) => c.id === id && !c.deletedAt);
    if (!company) return null;
    await assertCompanyRefs(locationRefs, input);

    const changes: FieldChanges = {};
    const assign = (key: keyof Company, next: unknown, clearable: boolean) => {
      if (next === undefined || (next === null && !clearable)) return;
      const value = clearable && (next === null || next === '') ? undefined : next;
      if (sameValue(company[key], value)) return;
      noteChange(changes, key, company[key], value);
      (company as unknown as Record<string, unknown>)[key] = value;
    };

    assign('name', input.name, false);
    assign('shortName', input.shortName, true);
    assign('locationId', input.locationId, false);
    if (input.locationId !== undefined) {
      company.locationName = LOCATION_BY_ID.get(input.locationId)?.name ?? company.locationName;
    }
    assign('chemicalStaff', input.chemicalStaff, false);
    assign('phdCount', input.phdCount, false);
    assign('established', input.established, false);
    assign('capital', input.capital, true);
    assign('strength', input.strength, true);
    assign('presentation', input.presentation, true);
    assign('remarks', input.remarks, true);
    assign('website', input.website, true);
    assign('contactEmail', input.contactEmail, true);
    company.updatedAt = nowIso();

    await memoryRepo.recordAudit({
      action: 'UPDATE',
      entity: 'company',
      entityId: id,
      entityLabel: company.name,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} updated company ${company.name}`,
      changes: Object.keys(changes).length ? changes : undefined,
    });

    return toCompanyRow(company);
  },

  async deleteCompanies(ids: string[], actor: Actor): Promise<number> {
    const store = getStore();
    let count = 0;

    for (const id of ids) {
      const company = store.companies.find((c) => c.id === id && !c.deletedAt);
      if (!company) continue;
      company.deletedAt = nowIso();
      count += 1;

      await memoryRepo.recordAudit({
        action: 'DELETE',
        entity: 'company',
        entityId: id,
        entityLabel: company.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} deleted company ${company.name}`,
      });
    }

    return count;
  },

  /* ── Synthesis ────────────────────────────────────────────────── */

  async listRoutes(productId: string): Promise<SynthesisRouteView[]> {
    return live(getStore().routes)
      .filter((r) => r.productId === productId)
      .sort(byPreferenceThenName)
      .map(toRouteView);
  },

  async getWhereUsed(productId: string, opts): Promise<WhereUsedEntry[]> {
    const store = getStore();
    const byId = new Map(store.products.map((p) => [p.id, p]));
    return traceConsumers(productId, liveEdges(), opts?.maxDepth ?? 6).flatMap((consumer) => {
      const product = byId.get(consumer.productId);
      if (!product || product.deletedAt) return [];
      return [
        {
          product: toSummary(product),
          depth: consumer.depth,
          routeId: consumer.routeId,
          routeName: consumer.routeName,
          role: consumer.role,
          via: consumer.via.flatMap((id) => {
            const step = byId.get(id);
            return step ? [{ id: step.id, name: step.name, slug: step.slug }] : [];
          }),
        },
      ];
    });
  },

  async createRoute(productId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null> {
    const store = getStore();
    const product = store.products.find((p) => p.id === productId && !p.deletedAt);
    if (!product) return null;

    assertRouteWritable({ outputId: productId, input, edges: liveEdges(), activeProductName });

    const id = `rte-${String(store.routes.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`;
    const timestamp = nowIso();
    if (input.isPreferred) {
      for (const r of live(store.routes)) if (r.productId === productId) r.isPreferred = false;
    }
    const route: SynthesisRoute = {
      id,
      productId,
      name: input.name,
      isPreferred: input.isPreferred,
      reviewStatus: input.reviewStatus,
      notes: input.notes || undefined,
      inputs: toRouteInputs(id, input.inputs),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    store.routes.push(route);

    await memoryRepo.recordAudit({
      action: 'CREATE',
      entity: 'product',
      entityId: productId,
      entityLabel: product.name,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} added synthesis route “${route.name}” to ${product.name}`,
    });
    return toRouteView(route);
  },

  async updateRoute(routeId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null> {
    const store = getStore();
    const route = live(store.routes).find((r) => r.id === routeId);
    const product = route && store.products.find((p) => p.id === route.productId && !p.deletedAt);
    if (!route || !product) return null;

    assertRouteWritable({
      outputId: route.productId,
      input,
      edges: liveEdges(routeId),
      activeProductName,
    });

    const changes = routeChanges(route, input, anyProductName);
    if (input.isPreferred) {
      for (const r of live(store.routes)) if (r.productId === route.productId && r.id !== routeId) r.isPreferred = false;
    }
    Object.assign(route, {
      name: input.name,
      isPreferred: input.isPreferred,
      reviewStatus: input.reviewStatus,
      notes: input.notes || undefined,
      inputs: toRouteInputs(routeId, input.inputs),
      updatedAt: nowIso(),
    });

    await memoryRepo.recordAudit({
      action: 'UPDATE',
      entity: 'product',
      entityId: product.id,
      entityLabel: product.name,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} updated synthesis route “${route.name}” on ${product.name}`,
      changes,
    });
    return toRouteView(route);
  },

  async deleteRoute(routeId: string, actor: Actor): Promise<boolean> {
    const store = getStore();
    const route = live(store.routes).find((r) => r.id === routeId);
    if (!route) return false;
    route.deletedAt = nowIso();
    route.isPreferred = false;
    const productName = anyProductName(route.productId) ?? 'Unknown product';

    await memoryRepo.recordAudit({
      action: 'DELETE',
      entity: 'product',
      entityId: route.productId,
      entityLabel: productName,
      actorId: actor.id,
      actorName: actor.name,
      summary: `${actor.name} removed synthesis route “${route.name}” from ${productName}`,
    });
    return true;
  },

  /* ── Structure search ─────────────────────────────────────────── */

  async structureSearch(query: StructureQuery): Promise<StructureSearchResult> {
    // The engine pages through listProducts; every candidate comes back in one page here.
    return runStructureSearch(query, async (filters) => {
      const rows = productRows(filters).sort(bySlug);
      return { rows, total: rows.length, page: 1, pageSize: Math.max(1, rows.length), pageCount: 1 };
    });
  },

  /* ── Unified search ───────────────────────────────────────────── */

  async search(q: string, opts): Promise<SearchHit[]> {
    const query = q.trim();
    if (!query) return [];

    const limit = opts?.limit ?? 20;
    const types = opts?.types ?? (['product', 'company', 'application', 'location'] as SearchHit['type'][]);
    const store = getStore();
    const hits: SearchHit[] = [];

    if (types.includes('product')) {
      for (const p of live(store.products).sort(bySlug)) {
        const m = bestMatch(query, [
          { name: 'Product name', value: p.name, weight: 1 },
          { name: 'CAS number', value: p.casNumber, weight: 1, cas: true },
          { name: 'Synonym', value: p.synonyms.join(' | '), weight: 0.85 },
          { name: 'Formula', value: p.molecularFormula, weight: 0.7 },
          { name: 'Application', value: p.applicationName, weight: 0.5 },
        ]);
        if (m.score > 0) {
          hits.push({
            type: 'product',
            id: p.id,
            slug: p.slug,
            title: p.name,
            subtitle: `${p.casNumber} · ${p.applicationName}`,
            matchedField: m.field,
            matchedValue: m.value,
            score: m.score * 1.1, // products are the primary entity
            href: `/products/${p.slug}`,
          });
        }
      }
    }

    if (types.includes('company')) {
      for (const c of live(store.companies).sort(bySlug)) {
        const m = bestMatch(query, [
          { name: 'Company name', value: c.name, weight: 1 },
          { name: 'Location', value: c.locationName, weight: 0.7 },
          { name: 'Strength', value: c.strength, weight: 0.6 },
        ]);
        if (m.score > 0) {
          hits.push({
            type: 'company',
            id: c.id,
            slug: c.slug,
            title: c.name,
            subtitle: `${c.locationName} · ${c.chemicalStaff} chemical staff`,
            matchedField: m.field,
            matchedValue: m.value,
            score: m.score,
            href: `/companies/${c.slug}`,
          });
        }
      }
    }

    if (types.includes('application')) {
      for (const a of APPLICATIONS) {
        const score = scoreMatch(query, a.name);
        if (score > 0) {
          hits.push({
            type: 'application',
            id: a.id,
            slug: a.slug,
            title: a.name,
            subtitle: 'Application',
            matchedField: 'Application',
            matchedValue: a.name,
            score: score * 0.75,
            href: `/search?application=${a.id}`,
          });
        }
      }
    }

    if (types.includes('location')) {
      for (const l of LOCATIONS) {
        const score = scoreMatch(query, l.name);
        if (score > 0) {
          hits.push({
            type: 'location',
            id: l.id,
            slug: l.slug,
            title: l.name,
            subtitle: `${l.state} · Location`,
            matchedField: 'Location',
            matchedValue: l.name,
            score: score * 0.7,
            href: `/companies?location=${l.id}`,
          });
        }
      }
    }

    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  },

  /* ── Analytics ────────────────────────────────────────────────── */

  async dashboard(): Promise<DashboardMetrics> {
    const store = getStore();
    const products = live(store.products);
    const companies = live(store.companies);
    const byId = new Map(products.map((p) => [p.id, p]));
    const recentProducts = recentProductIds(products).flatMap((id) => {
      const product = byId.get(id);
      return product ? [toProductRow(product)] : [];
    });

    return buildDashboard({
      products,
      companies,
      links: store.links,
      equipment: store.equipment,
      recentProducts,
      auditLogs: store.auditLogs,
    });
  },

  async equipmentCoverage() {
    const store = getStore();
    return buildEquipmentCoverage(live(store.companies), store.equipment);
  },

  async catalogueCounts() {
    const store = getStore();
    return { products: live(store.products).length, companies: live(store.companies).length };
  },

  /* ── Supporting entities ──────────────────────────────────────── */

  async listAuditLogs(limit = 50): Promise<AuditLog[]> {
    return getStore().auditLogs.slice(0, limit);
  },

  async pageAuditLogs({ page, pageSize, entityId }): Promise<Paginated<AuditLog>> {
    // The store keeps the audit trail newest first, and a filter keeps that order.
    const logs = getStore().auditLogs.filter((l) => !entityId || l.entityId === entityId);
    const bounds = pageWindow(page, pageSize);
    return {
      rows: logs.slice(bounds.skip, bounds.skip + bounds.pageSize),
      total: logs.length,
      page: bounds.page,
      pageSize: bounds.pageSize,
      pageCount: pageCountFor(logs.length, bounds.pageSize),
    };
  },

  async listEntityAuditLogs(entityId: string, limit = 25): Promise<AuditLog[]> {
    return getStore()
      .auditLogs.filter((l) => l.entityId === entityId)
      .slice(0, limit);
  },

  async listDocuments(scope): Promise<DocumentRecord[]> {
    if (!scope.productId && !scope.companyId) return [];
    const store = getStore();
    return store.documents
      .filter((d) => (scope.productId ? d.productId === scope.productId : d.companyId === scope.companyId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listUsers(): Promise<User[]> {
    return [...getStore().users].sort((a, b) => compareValues(a.name, b.name));
  },

  async getUserByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    return getStore().users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  },

  async revokeSession(sessionId: string, expiresAt: string): Promise<void> {
    const revoked = revokedSessions();
    const now = Date.now();
    for (const [id, expiry] of revoked) if (expiry <= now) revoked.delete(id);
    revoked.set(sessionId, Date.parse(expiresAt));
  },

  async isSessionRevoked(sessionId: string): Promise<boolean> {
    const expiry = revokedSessions().get(sessionId);
    return expiry !== undefined && expiry > Date.now();
  },

  async recordAudit(entry): Promise<AuditLog> {
    const store = getStore();
    const log: AuditLog = {
      ...entry,
      id: `aud-${Date.now().toString(36)}-${store.auditLogs.length}`,
      createdAt: nowIso(),
    };
    store.auditLogs.unshift(log);
    return log;
  },

  async allCompanies(): Promise<Company[]> {
    return live(getStore().companies).sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },

  async allProducts(): Promise<Product[]> {
    return live(getStore().products).sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },
};

/** Re-exported for report builders that need CAS-aware matching. */
export { scoreCas };
