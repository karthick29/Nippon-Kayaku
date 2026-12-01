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
  ProductStatus,
  ProductSummary,
  Role,
  RouteInputRole,
  RouteReviewStatus,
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
import { bestMatch, scoreMatch } from '@/lib/search-core';
import { slugify, uniqueSlug } from '@/lib/slug';
import { throwFieldError } from '@/server/field-error';
import { APPLICATIONS, EQUIPMENT_MASTER, LOCATIONS } from '@/data/masters';
import type {
  Actor,
  BulkProductPatch,
  CompanyInput,
  ProductInput,
  ProductPatch,
  Repository,
  RouteWriteInput,
} from './contract';
import {
  bySlug,
  compareValues,
  finishCompanyList,
  finishProductList,
  pageCountFor,
  pageWindow,
} from './lists';
import {
  buildDashboard,
  buildEquipmentCoverage,
  recentProductIds,
  type MetricCompany,
  type MetricEquipment,
  type MetricProduct,
} from './metrics';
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
   PostgreSQL adapter.

   Enabled with ASTRA_DATA_SOURCE=prisma and a DATABASE_URL. Implements
   the same Repository contract as the in-memory adapter. Filters run in
   SQL; ordering, ranking and paging run in ./lists; the dashboard in
   ./metrics; write rules in ./rules. Each write and its audit rows share
   one transaction.

   Setup:
     npm run db:generate && npm run db:push && npm run db:seed

   Typing note: the Prisma client is loaded through a structural type
   rather than the generated one, so `npm run typecheck` passes before
   `prisma generate` has ever run. Once you generate, swap
   `PrismaLike` for `PrismaClient` to get full model typing back.
   ════════════════════════════════════════════════════════════════════ */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Delegate = {
  findMany: (args?: any) => Promise<any[]>;
  findFirst: (args?: any) => Promise<any>;
  findUnique: (args?: any) => Promise<any>;
  create: (args: any) => Promise<any>;
  update: (args: any) => Promise<any>;
  updateMany: (args: any) => Promise<{ count: number }>;
  createMany: (args: any) => Promise<{ count: number }>;
  count: (args?: any) => Promise<number>;
  groupBy?: (args: any) => Promise<any[]>;
};

interface PrismaLike {
  product: Delegate;
  company: Delegate;
  productCompany: Delegate;
  companyEquipment: Delegate;
  equipmentMaster: Delegate;
  application: Delegate;
  productCategory: Delegate;
  companyLocation: Delegate;
  user: Delegate;
  auditLog: Delegate;
  document: Delegate;
  synthesisRoute: Delegate;
  routeInput: Delegate;
  revokedSession: {
    findUnique: (args: any) => Promise<{ id: string; expiresAt: Date } | null>;
    upsert: (args: any) => Promise<unknown>;
    deleteMany: (args: any) => Promise<{ count: number }>;
  };
  $transaction: <T>(fn: (tx: PrismaLike) => Promise<T>, options?: { timeout?: number }) => Promise<T>;
  $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;
  $disconnect: () => Promise<void>;
}

declare global {
  var __astraPrisma: PrismaLike | undefined;
}

function client(): PrismaLike {
  if (!globalThis.__astraPrisma) {
    // Required lazily so a missing generated client cannot break the
    // in-memory default path at import time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaClient } = require('@prisma/client');
    globalThis.__astraPrisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    }) as PrismaLike;
  }
  return globalThis.__astraPrisma;
}

/* ── Enum mapping ───────────────────────────────────────────────── */

const TO_DB: Record<ProductStatus, string> = {
  Commercial: 'COMMERCIAL',
  Development: 'DEVELOPMENT',
  Pilot: 'PILOT',
  Discontinued: 'DISCONTINUED',
};

const FROM_DB: Record<string, ProductStatus> = {
  COMMERCIAL: 'Commercial',
  DEVELOPMENT: 'Development',
  PILOT: 'Pilot',
  DISCONTINUED: 'Discontinued',
};

const ROLE_TO_DB: Record<RouteInputRole, string> = {
  'building-block': 'BUILDING_BLOCK',
  reagent: 'REAGENT',
  catalyst: 'CATALYST',
  solvent: 'SOLVENT',
};
const ROLE_FROM_DB: Record<string, RouteInputRole> = Object.fromEntries(
  Object.entries(ROLE_TO_DB).map(([app, db]) => [db, app as RouteInputRole]),
);
const REVIEW_TO_DB: Record<RouteReviewStatus, string> = { unreviewed: 'UNREVIEWED', reviewed: 'REVIEWED' };

/* ── Row mapping ────────────────────────────────────────────────── */

const PRODUCT_INCLUDE = {
  application: true,
  category: true,
  companies: { include: { company: { include: { location: true } } } },
} as const;

/** Enough of a product to render it inside a route or where-used list. */
const SUMMARY_INCLUDE = { companies: { include: { company: true } } } as const;

const ROUTE_INCLUDE = {
  inputs: { orderBy: { sortOrder: 'asc' }, include: { product: { include: SUMMARY_INCLUDE } } },
} as const;

function mapSummary(row: any): ProductSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    casNumber: row.casNumber,
    smiles: row.smiles ?? undefined,
    status: FROM_DB[row.status] ?? 'Development',
    companyCount: (row.companies ?? []).filter((link: any) => link.company && !link.company.deletedAt).length,
    deleted: Boolean(row.deletedAt),
  };
}

function mapRoute(row: any): SynthesisRoute {
  return {
    id: row.id,
    productId: row.productId,
    name: row.name,
    isPreferred: row.isPreferred,
    reviewStatus: row.reviewStatus === 'REVIEWED' ? 'reviewed' : 'unreviewed',
    notes: row.notes ?? undefined,
    inputs: (row.inputs ?? []).map((input: any) => ({
      id: input.id,
      routeId: input.routeId,
      role: ROLE_FROM_DB[input.role] ?? 'building-block',
      sortOrder: input.sortOrder,
      productId: input.productId ?? undefined,
      externalName: input.externalName ?? undefined,
      externalCas: input.externalCas ?? undefined,
      externalSmiles: input.externalSmiles ?? undefined,
      quantity: input.quantity ?? undefined,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

function mapRouteView(row: any): SynthesisRouteView {
  const route = mapRoute(row);
  return {
    ...route,
    inputs: route.inputs.map((input, index) => {
      const product = row.inputs[index]?.product;
      return product ? { ...input, product: mapSummary(product) } : input;
    }),
  };
}

function toInputRows(inputs: RouteWriteInput['inputs']) {
  return inputs.map((input, index) => ({
    role: ROLE_TO_DB[input.role],
    sortOrder: index,
    productId: input.productId ?? null,
    externalName: input.externalName ?? null,
    externalCas: input.externalCas ?? null,
    externalSmiles: input.externalSmiles ?? null,
    quantity: input.quantity ?? null,
  }));
}

/**
 * Live routes as graph edges (decision D11). Soft-deleted routes, routes whose
 * output is soft-deleted, and inputs that name a soft-deleted product are left
 * out. `excludeRouteId` drops the route being edited.
 */
async function loadEdges(excludeRouteId?: string, db: PrismaLike = client()): Promise<RouteEdge[]> {
  const rows = await db.synthesisRoute.findMany({
    where: {
      deletedAt: null,
      product: { deletedAt: null },
      ...(excludeRouteId ? { id: { not: excludeRouteId } } : {}),
    },
    include: { inputs: { include: { product: { select: { deletedAt: true } } } } },
  });
  return routeEdges(
    rows
      .map((row: any) => ({
        ...row,
        inputs: row.inputs.filter((input: any) => !input.productId || (input.product && !input.product.deletedAt)),
      }))
      .map(mapRoute),
  );
}

/** Names of the active catalogue products among `ids`, which is what assertRouteWritable needs. */
async function activeNames(db: PrismaLike, ids: Array<string | undefined>): Promise<Map<string, string>> {
  const wanted = ids.filter((id): id is string => Boolean(id));
  if (!wanted.length) return new Map();
  const rows = await db.product.findMany({
    where: { id: { in: wanted }, deletedAt: null },
    select: { id: true, name: true },
  });
  return new Map(rows.map((r: any) => [r.id, r.name]));
}

const COMPANY_INCLUDE = {
  location: true,
  equipment: { include: { equipment: true } },
  // Only what a product count needs: whether each linked product is still live.
  products: { select: { productId: true, product: { select: { deletedAt: true } } } },
} as const;

function mapProduct(row: any): Product {
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName ?? undefined,
    slug: row.slug,
    casNumber: row.casNumber,
    smiles: row.smiles ?? undefined,
    inchiKey: row.inchiKey ?? undefined,
    molecularFormula: row.molecularFormula ?? undefined,
    molecularWeight: row.molecularWeight ? Number(row.molecularWeight) : undefined,
    applicationId: row.applicationId,
    applicationName: row.application?.name ?? 'Unknown',
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? 'Unknown',
    status: FROM_DB[row.status] ?? 'Development',
    description: row.description ?? undefined,
    synonyms: row.synonyms ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

function mapProductRow(row: any): ProductRow {
  const companies = (row.companies ?? [])
    .filter((link: any) => link.company && !link.company.deletedAt)
    .map((link: any) => ({
      id: link.company.id,
      name: link.company.name,
      slug: link.company.slug,
      locationName: link.company.location?.name ?? 'Unknown',
    }))
    .sort((a: any, b: any) => compareValues(a.name, b.name) || bySlug(a, b));

  return { ...mapProduct(row), companyCount: companies.length, companies };
}

function mapCompany(row: any): Company {
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName ?? undefined,
    slug: row.slug,
    locationId: row.locationId,
    locationName: row.location?.name ?? 'Unknown',
    chemicalStaff: row.chemicalStaff,
    phdCount: row.phdCount,
    established: row.established,
    capital: row.capital ?? undefined,
    strength: row.strength ?? undefined,
    presentation: row.presentation ?? undefined,
    remarks: row.remarks ?? undefined,
    website: row.website ?? undefined,
    contactEmail: row.contactEmail ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

function mapCompanyRow(row: any): CompanyRow {
  return {
    ...mapCompany(row),
    productCount: new Set(
      (row.products ?? []).filter((link: any) => link.product && !link.product.deletedAt).map((link: any) => link.productId),
    ).size,
    equipmentCount: (row.equipment ?? []).filter((e: any) => e.available).length,
  };
}

function mapEquipment(row: any): CompanyEquipment {
  return {
    id: row.id,
    companyId: row.companyId,
    equipmentKey: (row.equipment?.key ?? row.equipmentKey) as EquipmentKey,
    available: row.available,
    count: row.count ?? undefined,
    specification: row.specification ?? undefined,
    capacity: row.capacity ?? undefined,
    remarks: row.remarks ?? undefined,
  };
}

function mapAudit(row: any): AuditLog {
  return {
    id: row.id,
    action: row.action,
    entity: row.entity,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    actorId: row.actorId ?? 'system',
    actorName: row.actorName,
    summary: row.summary,
    changes: row.changes ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapUser(row: any): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: (row.role?.key ?? 'VIEWER') as Role,
    title: row.title ?? undefined,
    active: row.active,
    lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function metricProduct(row: any): MetricProduct {
  return {
    id: row.id,
    slug: row.slug,
    status: FROM_DB[row.status] ?? 'Development',
    applicationId: row.applicationId,
    categoryId: row.categoryId,
    createdAt: row.createdAt.toISOString(),
  };
}

function metricCompany(row: any): MetricCompany {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    locationId: row.locationId,
    createdAt: row.createdAt.toISOString(),
  };
}

function metricEquipment(row: any): MetricEquipment {
  return {
    companyId: row.companyId,
    equipmentKey: row.equipment?.key as EquipmentKey,
    available: row.available,
  };
}

/* ── Write rules over the database ──────────────────────────────── */

function productRefLookup(db: PrismaLike): ProductRefLookup {
  return {
    hasApplication: async (id) => Boolean(await db.application.findUnique({ where: { id }, select: { id: true } })),
    hasCategory: async (id) => Boolean(await db.productCategory.findUnique({ where: { id }, select: { id: true } })),
    hasLiveCompany: async (id) =>
      Boolean(await db.company.findFirst({ where: { id, deletedAt: null }, select: { id: true } })),
  };
}

function locationLookup(db: PrismaLike): LocationLookup {
  return {
    hasLocation: async (id) => Boolean(await db.companyLocation.findUnique({ where: { id }, select: { id: true } })),
  };
}

function casLookup(db: PrismaLike): CasLookup {
  return {
    activeHolder: async (casNumber, exceptId) => {
      const row = await db.product.findFirst({
        where: { casNumber, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
        select: { name: true },
      });
      return row ? row.name : null;
    },
  };
}

/** Slugs that rows already hold, soft-deleted rows included (decision D8), among those starting with one of `bases`. */
async function takenSlugs(db: PrismaLike, model: 'product' | 'company', bases: string[]): Promise<Set<string>> {
  const prefixes = [...new Set(bases)];
  if (!prefixes.length) return new Set();
  const delegate = model === 'product' ? db.product : db.company;
  const rows = await delegate.findMany({
    where: { OR: prefixes.map((base) => ({ slug: { startsWith: base } })) },
    select: { slug: true },
  });
  return new Set(rows.map((row: any) => row.slug as string));
}

/**
 * A slug no row uses, soft-deleted rows included, so a URL is never reused
 * (decision D8). The name's slug is the base; -2, -3 and so on follow.
 */
async function freeSlug(db: PrismaLike, model: 'product' | 'company', name: string, fallback: string): Promise<string> {
  const base = slugify(name, fallback);
  const taken = await takenSlugs(db, model, [base]);
  return uniqueSlug(base, (slug) => taken.has(slug));
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
}

/**
 * Runs one write, mapping database unique violations onto the form:
 *  - a CAS number taken by a concurrent write is a 422 on casNumber;
 *  - a slug taken by a concurrent create is retried with the next free slug
 *    (`slugRetries` times, each in a fresh transaction), then becomes a 422 on name.
 */
async function guardUnique<T>(attempt: () => Promise<T>, slugRetries = 0): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const target = JSON.stringify((error as { meta?: { target?: unknown } }).meta?.target ?? '').toLowerCase();
      if (target.includes('cas')) {
        throwFieldError(['casNumber'], 'Another active product already uses this CAS number');
      }
      if (target.includes('slug')) {
        if (tries < slugRetries) continue;
        throwFieldError(['name'], 'This name is being used by another record. Try again.');
      }
      throw error;
    }
  }
}

/* ── Audit ──────────────────────────────────────────────────────── */

type AuditEntry = Omit<AuditLog, 'id' | 'createdAt'>;

function auditData(entry: AuditEntry) {
  return {
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    entityLabel: entry.entityLabel,
    actorId: entry.actorId === 'system' ? null : entry.actorId,
    actorName: entry.actorName,
    summary: entry.summary,
    changes: entry.changes ?? undefined,
  };
}

async function writeAudit(db: PrismaLike, entry: AuditEntry): Promise<AuditLog> {
  return mapAudit(await db.auditLog.create({ data: auditData(entry) }));
}

/* ── Field diffs ────────────────────────────────────────────────── */

/**
 * The stored values a product PATCH changes, and the audit diff for them.
 * Null (or '') clears a clearable field; undefined leaves it alone (decision D7).
 * The slug never changes (decision D8).
 */
function productPatchData(
  row: any,
  patch: ProductPatch | BulkProductPatch,
): { data: Record<string, unknown>; changes: FieldChanges } {
  const current = {
    ...row,
    molecularWeight: row.molecularWeight === null || row.molecularWeight === undefined ? null : Number(row.molecularWeight),
  };
  const data: Record<string, unknown> = {};
  const changes: FieldChanges = {};
  const put = (field: string, next: unknown, clearable: boolean) => {
    if (next === undefined || (next === null && !clearable)) return;
    const value = clearable && (next === null || next === '') ? null : next;
    const was = current[field];
    if (sameValue(was, value)) return;
    data[field] = value;
    noteChange(changes, field, was, value);
  };

  const p = patch as ProductPatch;
  put('name', p.name, false);
  put('shortName', p.shortName, true);
  put('casNumber', p.casNumber, false);
  put('smiles', p.smiles, true);
  put('inchiKey', p.inchiKey, true);
  put('molecularFormula', p.molecularFormula, true);
  put('molecularWeight', p.molecularWeight, true);
  put('description', p.description, true);
  put('synonyms', p.synonyms, false);
  put('applicationId', p.applicationId, false);
  put('categoryId', p.categoryId, false);
  if (p.status !== undefined && p.status !== FROM_DB[row.status]) {
    data.status = TO_DB[p.status];
    noteChange(changes, 'status', FROM_DB[row.status], p.status);
  }
  return { data, changes };
}

/** The same rule for company fields. The slug never changes (decision D8). */
function companyPatchData(
  row: any,
  patch: Partial<CompanyInput>,
): { data: Record<string, unknown>; changes: FieldChanges } {
  const data: Record<string, unknown> = {};
  const changes: FieldChanges = {};
  const put = (field: string, next: unknown, clearable: boolean) => {
    if (next === undefined || (next === null && !clearable)) return;
    const value = clearable && (next === null || next === '') ? null : next;
    const was = row[field];
    if (sameValue(was, value)) return;
    data[field] = value;
    noteChange(changes, field, was, value);
  };

  put('name', patch.name, false);
  put('shortName', patch.shortName, true);
  put('locationId', patch.locationId, false);
  put('chemicalStaff', patch.chemicalStaff, false);
  put('phdCount', patch.phdCount, false);
  put('established', patch.established, false);
  put('capital', patch.capital, true);
  put('strength', patch.strength, true);
  put('presentation', patch.presentation, true);
  put('remarks', patch.remarks, true);
  put('website', patch.website, true);
  put('contactEmail', patch.contactEmail, true);
  return { data, changes };
}

/* ── Queries ────────────────────────────────────────────────────── */

/**
 * SQL filters for the product list. Each supplier facet is its own "some live
 * supplier" test, as in the memory adapter. The equipment facet requires one
 * supplier to hold every selected capability (decision D13).
 */
function productWhere(query: ProductQuery): Record<string, unknown> {
  const where: Record<string, unknown> = { deletedAt: null };
  if (query.status?.length) where.status = { in: query.status.map((s) => TO_DB[s]) };
  if (query.applicationId?.length) where.applicationId = { in: query.applicationId };
  if (query.categoryId?.length) where.categoryId = { in: query.categoryId };

  const supplierFacets: Record<string, unknown>[] = [];
  if (query.companyId?.length) {
    supplierFacets.push({ companies: { some: { companyId: { in: query.companyId }, company: { deletedAt: null } } } });
  }
  if (query.locationId?.length) {
    supplierFacets.push({
      companies: { some: { company: { deletedAt: null, locationId: { in: query.locationId } } } },
    });
  }
  if (query.equipment?.length) {
    supplierFacets.push({
      companies: {
        some: {
          company: {
            deletedAt: null,
            AND: query.equipment.map((key) => ({ equipment: { some: { available: true, equipment: { key } } } })),
          },
        },
      },
    });
  }
  if (supplierFacets.length) where.AND = supplierFacets;
  return where;
}

function companyWhere(query: CompanyQuery): Record<string, unknown> {
  const where: Record<string, unknown> = { deletedAt: null };
  if (query.locationId?.length) where.locationId = { in: query.locationId };
  if (query.minStaff) where.chemicalStaff = { gte: query.minStaff };
  if (query.equipment?.length) {
    where.AND = query.equipment.map((key) => ({ equipment: { some: { available: true, equipment: { key } } } }));
  }
  return where;
}

/** Live products that pass the list facets, before ordering and paging. */
async function productRowsFor(query: ProductQuery): Promise<ProductRow[]> {
  const records = await client().product.findMany({ where: productWhere(query), include: PRODUCT_INCLUDE });
  return records.map(mapProductRow);
}

/**
 * Taken first in every route write. The cycle check reads every live route, so two
 * writes must not both run it before either commits. The lock is released at commit.
 */
async function lockRouteGraph(tx: PrismaLike): Promise<void> {
  await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(7283041)) AS lock_taken`;
}

/**
 * Writes one product and its audit row inside the caller's transaction. The
 * checks have passed, and `slug` is the one they allocated.
 */
async function insertProductRow(tx: PrismaLike, input: ProductInput, slug: string, actor: Actor): Promise<ProductRow> {
  const links = input.companies ?? [];
  const capitalById = new Map<string, string | null>();
  if (links.length) {
    const companies = await tx.company.findMany({
      where: { id: { in: links.map((l) => l.companyId) } },
      select: { id: true, capital: true },
    });
    for (const c of companies) capitalById.set(c.id, c.capital ?? null);
  }

  const created = await tx.product.create({
    data: {
      name: input.name,
      shortName: input.shortName || null,
      slug,
      casNumber: input.casNumber,
      smiles: input.smiles || null,
      inchiKey: input.inchiKey || null,
      molecularFormula: input.molecularFormula || null,
      molecularWeight: input.molecularWeight ?? null,
      applicationId: input.applicationId,
      categoryId: input.categoryId,
      status: TO_DB[input.status],
      description: input.description || null,
      synonyms: input.synonyms ?? [],
      companies: links.length
        ? {
            create: links.map((c, i) => ({
              companyId: c.companyId,
              productCodes: linkProductCodes(c.productCodes, i),
              strength: c.strength || null,
              presentation: c.presentation || null,
              remarks: c.remarks || null,
              capital: capitalById.get(c.companyId) ?? null,
              status: TO_DB[input.status],
            })),
          }
        : undefined,
    },
    include: PRODUCT_INCLUDE,
  });

  await writeAudit(tx, {
    action: 'CREATE',
    entity: 'product',
    entityId: created.id,
    entityLabel: created.name,
    actorId: actor.id,
    actorName: actor.name,
    summary: `${actor.name} added product ${created.name}`,
  });

  return mapProductRow(created);
}

/* ── Adapter ────────────────────────────────────────────────────── */

export const prismaRepo: Repository = {
  async listProducts(query: ProductQuery): Promise<Paginated<ProductRow>> {
    return finishProductList(await productRowsFor(query), query);
  },

  async getProduct(idOrSlug: string): Promise<ProductRow | null> {
    const db = client();
    const row = await db.product.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], deletedAt: null },
      include: PRODUCT_INCLUDE,
    });
    return row ? mapProductRow(row) : null;
  },

  async getProductCompanies(productId: string): Promise<ProductCompanyRow[]> {
    const db = client();
    const links = await db.productCompany.findMany({
      where: { productId, company: { deletedAt: null } },
      include: { company: { include: COMPANY_INCLUDE } },
    });

    const rows: ProductCompanyRow[] = links.map((link: any) => {
      const equipment = {} as Record<EquipmentKey, CompanyEquipment | undefined>;
      for (const spec of EQUIPMENT_MASTER) {
        const entry = (link.company.equipment ?? []).find((e: any) => e.equipment?.key === spec.key);
        equipment[spec.key] = entry ? mapEquipment(entry) : undefined;
      }

      return {
        linkId: link.id,
        company: mapCompany(link.company),
        equipment,
        productCodes: link.productCodes ?? [],
        strength: link.strength ?? undefined,
        presentation: link.presentation ?? undefined,
        capital: link.capital ?? undefined,
        remarks: link.remarks ?? undefined,
        status: FROM_DB[link.status] ?? 'Development',
      };
    });

    return rows.sort((a, b) => compareValues(a.company.name, b.company.name) || bySlug(a.company, b.company));
  },

  async createProduct(input: ProductInput, actor: Actor): Promise<ProductRow> {
    const db = client();
    return guardUnique(
      () =>
        db.$transaction(async (tx) => {
          throwIssues([
            ...(await productRefIssues(productRefLookup(tx), input)),
            ...(await casIssues(casLookup(tx), input.casNumber)),
          ]);
          const slug = await freeSlug(tx, 'product', input.name, 'product');
          return insertProductRow(tx, input, slug, actor);
        }),
      2,
    );
  },

  async createProducts(rows: ProductInput[], actor: Actor): Promise<ProductRow[]> {
    if (rows.length === 0) return [];
    const db = client();
    return guardUnique(
      () =>
        db.$transaction(
          async (tx) => {
            // Every row is checked before the first write. A failing batch writes nothing and
            // throws one ZodError with an issue per failing field; each path starts with the row index.
            const issues: RuleIssues = [];
            const taken = await takenSlugs(
              tx,
              'product',
              rows.map((r) => slugify(r.name, 'product')),
            );
            const holderInBatch = new Map<string, string>();
            const plannedSlugs = new Set<string>();
            const slugs: string[] = [];
            for (const [index, input] of rows.entries()) {
              issues.push(...(await productRefIssues(productRefLookup(tx), input, [index])));
              issues.push(...(await casIssues(casLookup(tx), input.casNumber, undefined, [index])));
              const earlier = holderInBatch.get(input.casNumber);
              if (earlier !== undefined) {
                issues.push(
                  ruleIssue([index, 'casNumber'], `CAS number ${input.casNumber} is also used by ${earlier} in this batch`),
                );
              } else {
                holderInBatch.set(input.casNumber, input.name);
              }
              const slug = uniqueSlug(
                slugify(input.name, 'product'),
                (s) => taken.has(s) || plannedSlugs.has(s),
              );
              plannedSlugs.add(slug);
              slugs.push(slug);
            }
            throwIssues(issues);

            const created: ProductRow[] = [];
            for (const [index, input] of rows.entries()) {
              created.push(await insertProductRow(tx, input, slugs[index]!, actor));
            }
            return created;
          },
          { timeout: 30_000 },
        ),
      2,
    );
  },

  async updateProduct(id: string, input: ProductPatch, actor: Actor): Promise<ProductRow | null> {
    const db = client();
    return guardUnique(() =>
      db.$transaction(async (tx) => {
        const existing = await tx.product.findUnique({ where: { id } });
        if (!existing || existing.deletedAt) return null;
        await assertProductRefs(productRefLookup(tx), input);
        await assertCasAvailable(casLookup(tx), input.casNumber, id);

        const { data, changes } = productPatchData(existing, input);
        const updated = await tx.product.update({ where: { id }, data, include: PRODUCT_INCLUDE });

        await writeAudit(tx, {
          action: 'UPDATE',
          entity: 'product',
          entityId: id,
          entityLabel: updated.name,
          actorId: actor.id,
          actorName: actor.name,
          summary: `${actor.name} updated product ${updated.name}`,
          changes: Object.keys(changes).length ? changes : undefined,
        });

        return mapProductRow(updated);
      }),
    );
  },

  async updateProducts(ids: string[], input: BulkProductPatch, actor: Actor): Promise<{ changed: number }> {
    const db = client();
    const targetIds = [...new Set(ids)];
    return db.$transaction(
      async (tx) => {
        await assertProductRefs(productRefLookup(tx), { applicationId: input.applicationId, categoryId: input.categoryId });
        const rows: any[] = await tx.product.findMany({ where: { id: { in: targetIds }, deletedAt: null } });
        if (rows.length === 0) return { changed: 0 };

        // Only rows whose stored values would change are written.
        const plans = rows
          .map((row) => ({ row, changes: productPatchData(row, input).changes }))
          .filter((plan) => Object.keys(plan.changes).length > 0);
        if (plans.length === 0) return { changed: 0 };

        const writeIds = plans.map((plan) => plan.row.id);
        const before = new Map<string, string>(
          rows.map((row) => [row.id, JSON.stringify(storedProductValues(mapProduct(row)))]),
        );
        const data: Record<string, unknown> = { updatedAt: new Date() };
        if (input.status !== undefined) data.status = TO_DB[input.status];
        if (input.applicationId !== undefined) data.applicationId = input.applicationId;
        if (input.categoryId !== undefined) data.categoryId = input.categoryId;
        await tx.product.updateMany({ where: { id: { in: writeIds }, deletedAt: null }, data });

        // Compare before and after: a row counts only when its stored values differ now.
        const after: any[] = await tx.product.findMany({ where: { id: { in: writeIds } } });
        const afterById = new Map<string, string>(
          after.map((row) => [row.id, JSON.stringify(storedProductValues(mapProduct(row)))]),
        );
        const changed = plans.filter((plan) => afterById.get(plan.row.id) !== before.get(plan.row.id));

        if (changed.length) {
          await tx.auditLog.createMany({
            data: changed.map((plan) =>
              auditData({
                action: 'UPDATE',
                entity: 'product',
                entityId: plan.row.id,
                entityLabel: plan.row.name,
                actorId: actor.id,
                actorName: actor.name,
                summary: `${actor.name} updated product ${plan.row.name}`,
                changes: plan.changes,
              }),
            ),
          });
        }

        return { changed: changed.length };
      },
      { timeout: 15_000 },
    );
  },

  async deleteProducts(ids: string[], actor: Actor): Promise<number> {
    const db = client();
    return db.$transaction(async (tx) => {
      const targets = await tx.product.findMany({ where: { id: { in: ids }, deletedAt: null } });
      if (targets.length === 0) return 0;

      // Soft delete — the row and its history survive.
      const result = await tx.product.updateMany({
        where: { id: { in: targets.map((t: any) => t.id) }, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      await tx.auditLog.createMany({
        data: targets.map((target: any) =>
          auditData({
            action: 'DELETE',
            entity: 'product',
            entityId: target.id,
            entityLabel: target.name,
            actorId: actor.id,
            actorName: actor.name,
            summary: `${actor.name} deleted product ${target.name}`,
          }),
        ),
      });

      return result.count;
    });
  },

  async listCompanies(query: CompanyQuery): Promise<Paginated<CompanyRow>> {
    const records = await client().company.findMany({ where: companyWhere(query), include: COMPANY_INCLUDE });
    return finishCompanyList(records.map(mapCompanyRow), query);
  },

  async getCompany(idOrSlug: string): Promise<CompanyRow | null> {
    const db = client();
    const row = await db.company.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], deletedAt: null },
      include: COMPANY_INCLUDE,
    });
    return row ? mapCompanyRow(row) : null;
  },

  async getCompanyEquipment(companyId: string): Promise<CompanyEquipment[]> {
    const db = client();
    const rows = await db.companyEquipment.findMany({
      where: { companyId },
      include: { equipment: true },
      orderBy: { equipment: { sortOrder: 'asc' } },
    });
    return rows.map(mapEquipment);
  },

  async getCompanyProducts(companyId: string): Promise<ProductRow[]> {
    const db = client();
    const rows = await db.product.findMany({
      where: { deletedAt: null, companies: { some: { companyId } } },
      include: PRODUCT_INCLUDE,
    });
    return rows.map(mapProductRow).sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },

  async createCompany(input: CompanyInput, actor: Actor): Promise<CompanyRow> {
    const db = client();
    return guardUnique(
      () =>
        db.$transaction(async (tx) => {
          await assertCompanyRefs(locationLookup(tx), input);
          const slug = await freeSlug(tx, 'company', input.name, 'company');
          const masters = await tx.equipmentMaster.findMany();

          const created = await tx.company.create({
            data: {
              name: input.name,
              shortName: input.shortName || null,
              slug,
              locationId: input.locationId,
              chemicalStaff: input.chemicalStaff,
              phdCount: input.phdCount,
              established: input.established,
              capital: input.capital || null,
              strength: input.strength || null,
              presentation: input.presentation || null,
              remarks: input.remarks || null,
              website: input.website || null,
              contactEmail: input.contactEmail || null,
              // Seed an empty capability row per type so the Equipment tab is
              // a complete, editable matrix from day one.
              equipment: { create: masters.map((m: any) => ({ equipmentId: m.id, available: false })) },
            },
            include: COMPANY_INCLUDE,
          });

          await writeAudit(tx, {
            action: 'CREATE',
            entity: 'company',
            entityId: created.id,
            entityLabel: created.name,
            actorId: actor.id,
            actorName: actor.name,
            summary: `${actor.name} added company ${created.name}`,
          });

          return mapCompanyRow(created);
        }),
      2,
    );
  },

  async updateCompany(id: string, input: Partial<CompanyInput>, actor: Actor): Promise<CompanyRow | null> {
    const db = client();
    return db.$transaction(async (tx) => {
      const existing = await tx.company.findUnique({ where: { id } });
      if (!existing || existing.deletedAt) return null;
      await assertCompanyRefs(locationLookup(tx), input);

      const { data, changes } = companyPatchData(existing, input);
      const updated = await tx.company.update({ where: { id }, data, include: COMPANY_INCLUDE });

      await writeAudit(tx, {
        action: 'UPDATE',
        entity: 'company',
        entityId: id,
        entityLabel: updated.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} updated company ${updated.name}`,
        changes: Object.keys(changes).length ? changes : undefined,
      });

      return mapCompanyRow(updated);
    });
  },

  async deleteCompanies(ids: string[], actor: Actor): Promise<number> {
    const db = client();
    return db.$transaction(async (tx) => {
      const targets = await tx.company.findMany({ where: { id: { in: ids }, deletedAt: null } });
      if (targets.length === 0) return 0;

      const result = await tx.company.updateMany({
        where: { id: { in: targets.map((t: any) => t.id) }, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      await tx.auditLog.createMany({
        data: targets.map((target: any) =>
          auditData({
            action: 'DELETE',
            entity: 'company',
            entityId: target.id,
            entityLabel: target.name,
            actorId: actor.id,
            actorName: actor.name,
            summary: `${actor.name} deleted company ${target.name}`,
          }),
        ),
      });

      return result.count;
    });
  },

  async listRoutes(productId: string): Promise<SynthesisRouteView[]> {
    const rows = await client().synthesisRoute.findMany({
      where: { productId, deletedAt: null },
      include: ROUTE_INCLUDE,
    });
    return rows
      .map(mapRouteView)
      .sort((a, b) => Number(b.isPreferred) - Number(a.isPreferred) || compareValues(a.name, b.name));
  },

  async getWhereUsed(productId: string, opts): Promise<WhereUsedEntry[]> {
    // A removed product is never a node or a step: trace over edges between live products only
    // (the same rule as liveEdges in lib/synthesis.ts).
    const liveIds = new Set(
      (await client().product.findMany({ where: { deletedAt: null }, select: { id: true } })).map((r: any) => r.id),
    );
    const edges = (await loadEdges()).filter((edge) => liveIds.has(edge.from) && liveIds.has(edge.to));
    const traced = traceConsumers(productId, edges, opts?.maxDepth ?? 6);
    if (!traced.length) return [];
    const ids = [...new Set(traced.flatMap((c) => [c.productId, ...c.via]))];
    const rows = await client().product.findMany({ where: { id: { in: ids } }, include: SUMMARY_INCLUDE });
    const byId = new Map(rows.map((r: any) => [r.id, r]));

    return traced.flatMap((consumer) => {
      const product: any = byId.get(consumer.productId);
      if (!product || product.deletedAt) return [];
      return [
        {
          product: mapSummary(product),
          depth: consumer.depth,
          routeId: consumer.routeId,
          routeName: consumer.routeName,
          role: consumer.role,
          via: consumer.via.flatMap((id) => {
            const step: any = byId.get(id);
            return step ? [{ id: step.id, name: step.name, slug: step.slug }] : [];
          }),
        },
      ];
    });
  },

  async createRoute(productId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null> {
    const db = client();
    return db.$transaction(async (tx) => {
      await lockRouteGraph(tx);
      const product = await tx.product.findFirst({ where: { id: productId, deletedAt: null } });
      if (!product) return null;

      const names = await activeNames(tx, input.inputs.map((i) => i.productId));
      assertRouteWritable({
        outputId: productId,
        input,
        edges: await loadEdges(undefined, tx),
        activeProductName: (id) => names.get(id),
      });

      if (input.isPreferred) {
        await tx.synthesisRoute.updateMany({ where: { productId, deletedAt: null }, data: { isPreferred: false } });
      }
      const created = await tx.synthesisRoute.create({
        data: {
          productId,
          name: input.name,
          isPreferred: input.isPreferred,
          reviewStatus: REVIEW_TO_DB[input.reviewStatus],
          notes: input.notes || null,
          inputs: { create: toInputRows(input.inputs) },
        },
        include: ROUTE_INCLUDE,
      });

      await writeAudit(tx, {
        action: 'CREATE',
        entity: 'product',
        entityId: productId,
        entityLabel: product.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} added synthesis route “${input.name}” to ${product.name}`,
      });
      return mapRouteView(created);
    });
  },

  async updateRoute(routeId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null> {
    const db = client();
    return db.$transaction(async (tx) => {
      await lockRouteGraph(tx);
      const existing = await tx.synthesisRoute.findFirst({
        where: { id: routeId, deletedAt: null },
        include: { ...ROUTE_INCLUDE, product: true },
      });
      if (!existing || existing.product?.deletedAt) return null;

      const names = await activeNames(tx, input.inputs.map((i) => i.productId));
      assertRouteWritable({
        outputId: existing.productId,
        input,
        edges: await loadEdges(routeId, tx),
        activeProductName: (id) => names.get(id),
      });

      // Old inputs' names come from the include; new ones from the lookup above.
      const oldNames = new Map<string, string>(
        existing.inputs.filter((i: any) => i.product).map((i: any) => [i.product.id, i.product.name]),
      );
      const changes = routeChanges(mapRoute(existing), input, (id) => names.get(id) ?? oldNames.get(id));

      if (input.isPreferred) {
        await tx.synthesisRoute.updateMany({
          where: { productId: existing.productId, deletedAt: null, id: { not: routeId } },
          data: { isPreferred: false },
        });
      }
      const updated = await tx.synthesisRoute.update({
        where: { id: routeId },
        data: {
          name: input.name,
          isPreferred: input.isPreferred,
          reviewStatus: REVIEW_TO_DB[input.reviewStatus],
          notes: input.notes || null,
          // Replace wholesale in one statement — no window with a half-written route.
          inputs: { deleteMany: {}, create: toInputRows(input.inputs) },
        },
        include: ROUTE_INCLUDE,
      });

      await writeAudit(tx, {
        action: 'UPDATE',
        entity: 'product',
        entityId: existing.productId,
        entityLabel: existing.product.name,
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} updated synthesis route “${input.name}” on ${existing.product.name}`,
        changes,
      });
      return mapRouteView(updated);
    });
  },

  async deleteRoute(routeId: string, actor: Actor): Promise<boolean> {
    const db = client();
    return db.$transaction(async (tx) => {
      const existing = await tx.synthesisRoute.findFirst({
        where: { id: routeId, deletedAt: null },
        include: { product: true },
      });
      if (!existing) return false;
      await tx.synthesisRoute.update({
        where: { id: routeId },
        data: { deletedAt: new Date(), isPreferred: false },
      });

      await writeAudit(tx, {
        action: 'DELETE',
        entity: 'product',
        entityId: existing.productId,
        entityLabel: existing.product?.name ?? 'Unknown product',
        actorId: actor.id,
        actorName: actor.name,
        summary: `${actor.name} removed synthesis route “${existing.name}” from ${existing.product?.name ?? 'a product'}`,
      });
      return true;
    });
  },

  async structureSearch(query: StructureQuery): Promise<StructureSearchResult> {
    // Facet filters run in SQL; every candidate is loaded once, and the engine's
    // paging loop then sees a single page.
    return runStructureSearch(query, async (filters) => {
      const rows = (await productRowsFor(filters)).sort(bySlug);
      return { rows, total: rows.length, page: 1, pageSize: Math.max(1, rows.length), pageCount: 1 };
    });
  },

  async search(q: string, opts): Promise<SearchHit[]> {
    const query = q.trim();
    if (!query) return [];

    const limit = opts?.limit ?? 20;
    const types = opts?.types ?? (['product', 'company', 'application', 'location'] as SearchHit['type'][]);
    const db = client();
    const hits: SearchHit[] = [];

    if (types.includes('product')) {
      // Only the columns the match and the hit need.
      const rows = await db.product.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          name: true,
          slug: true,
          casNumber: true,
          synonyms: true,
          molecularFormula: true,
          application: { select: { name: true } },
        },
      });
      for (const row of rows.sort(bySlug)) {
        const applicationName: string = row.application?.name ?? 'Unknown';
        const m = bestMatch(query, [
          { name: 'Product name', value: row.name, weight: 1 },
          { name: 'CAS number', value: row.casNumber, weight: 1, cas: true },
          { name: 'Synonym', value: row.synonyms.join(' | '), weight: 0.85 },
          { name: 'Formula', value: row.molecularFormula ?? undefined, weight: 0.7 },
          { name: 'Application', value: applicationName, weight: 0.5 },
        ]);
        if (m.score > 0) {
          hits.push({
            type: 'product',
            id: row.id,
            slug: row.slug,
            title: row.name,
            subtitle: `${row.casNumber} · ${applicationName}`,
            matchedField: m.field,
            matchedValue: m.value,
            score: m.score * 1.1,
            href: `/products/${row.slug}`,
          });
        }
      }
    }

    if (types.includes('company')) {
      const rows = await db.company.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          name: true,
          slug: true,
          strength: true,
          chemicalStaff: true,
          location: { select: { name: true } },
        },
      });
      for (const row of rows.sort(bySlug)) {
        const locationName: string = row.location?.name ?? 'Unknown';
        const m = bestMatch(query, [
          { name: 'Company name', value: row.name, weight: 1 },
          { name: 'Location', value: locationName, weight: 0.7 },
          { name: 'Strength', value: row.strength ?? undefined, weight: 0.6 },
        ]);
        if (m.score > 0) {
          hits.push({
            type: 'company',
            id: row.id,
            slug: row.slug,
            title: row.name,
            subtitle: `${locationName} · ${row.chemicalStaff} chemical staff`,
            matchedField: m.field,
            matchedValue: m.value,
            score: m.score,
            href: `/companies/${row.slug}`,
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

  async dashboard(): Promise<DashboardMetrics> {
    const db = client();
    // Narrow selects: the metrics need columns and counts, not whole entity graphs.
    const [products, companies, links, equipment, activity] = await Promise.all([
      db.product.findMany({
        where: { deletedAt: null },
        select: { id: true, slug: true, status: true, applicationId: true, categoryId: true, createdAt: true },
      }),
      db.company.findMany({
        where: { deletedAt: null },
        select: { id: true, slug: true, name: true, locationId: true, createdAt: true },
      }),
      db.productCompany.findMany({
        where: { product: { deletedAt: null }, company: { deletedAt: null } },
        select: { productId: true, companyId: true },
      }),
      db.companyEquipment.findMany({
        where: { available: true, company: { deletedAt: null } },
        select: { companyId: true, available: true, equipment: { select: { key: true } } },
      }),
      db.auditLog.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20 }),
    ]);

    const metricProducts = products.map(metricProduct);
    const recentIds = recentProductIds(metricProducts);
    const recentRows: any[] = recentIds.length
      ? await db.product.findMany({ where: { id: { in: recentIds } }, include: PRODUCT_INCLUDE })
      : [];
    const byId = new Map(recentRows.map((r: any) => [r.id, r]));
    const recentProducts = recentIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [mapProductRow(row)] : [];
    });

    return buildDashboard({
      products: metricProducts,
      companies: companies.map(metricCompany),
      links: links.map((l: any) => ({ productId: l.productId, companyId: l.companyId })),
      equipment: equipment.map(metricEquipment),
      recentProducts,
      auditLogs: activity.map(mapAudit),
    });
  },

  async equipmentCoverage() {
    const db = client();
    const [companies, equipment] = await Promise.all([
      db.company.findMany({
        where: { deletedAt: null },
        select: { id: true, slug: true, name: true, locationId: true, createdAt: true },
      }),
      db.companyEquipment.findMany({
        where: { available: true, company: { deletedAt: null } },
        select: { companyId: true, available: true, equipment: { select: { key: true } } },
      }),
    ]);
    return buildEquipmentCoverage(companies.map(metricCompany), equipment.map(metricEquipment));
  },

  async catalogueCounts() {
    const db = client();
    const [products, companies] = await Promise.all([
      db.product.count({ where: { deletedAt: null } }),
      db.company.count({ where: { deletedAt: null } }),
    ]);
    return { products, companies };
  },

  async listAuditLogs(limit = 50): Promise<AuditLog[]> {
    const rows = await client().auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(mapAudit);
  },

  async pageAuditLogs({ page, pageSize, entityId }): Promise<Paginated<AuditLog>> {
    const db = client();
    const where = entityId ? { entityId } : {};
    const total = await db.auditLog.count({ where });
    const bounds = pageWindow(page, pageSize);
    // A page past the end is empty, with the real total; no query is needed for it.
    const rows: any[] =
      bounds.skip >= total
        ? []
        : await db.auditLog.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: bounds.skip,
            take: bounds.pageSize,
          });
    return {
      rows: rows.map(mapAudit),
      total,
      page: bounds.page,
      pageSize: bounds.pageSize,
      pageCount: pageCountFor(total, bounds.pageSize),
    };
  },

  async listEntityAuditLogs(entityId: string, limit = 25): Promise<AuditLog[]> {
    const rows = await client().auditLog.findMany({
      where: { entityId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(mapAudit);
  },

  async listDocuments(scope): Promise<DocumentRecord[]> {
    if (!scope.productId && !scope.companyId) return [];
    const where = scope.productId ? { productId: scope.productId } : { companyId: scope.companyId };
    const rows = await client().document.findMany({
      where,
      include: { uploadedBy: true },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((row: any) => ({
      id: row.id,
      productId: row.productId ?? undefined,
      companyId: row.companyId ?? undefined,
      name: row.name,
      kind: row.kind,
      sizeKb: row.sizeKb,
      version: row.version,
      uploadedById: row.uploadedById ?? '',
      uploadedByName: row.uploadedBy?.name ?? 'Unknown',
      createdAt: row.createdAt.toISOString(),
    }));
  },

  async listUsers(): Promise<User[]> {
    const rows = await client().user.findMany({
      where: { deletedAt: null },
      include: { role: true },
    });
    return rows.map(mapUser).sort((a, b) => compareValues(a.name, b.name));
  },

  async getUserByEmail(email: string): Promise<User | null> {
    const row = await client().user.findFirst({
      where: { email: email.trim().toLowerCase(), deletedAt: null },
      include: { role: true },
    });
    return row ? mapUser(row) : null;
  },

  async revokeSession(sessionId: string, expiresAt: string): Promise<void> {
    const expires = new Date(expiresAt);
    await client().revokedSession.upsert({
      where: { id: sessionId },
      create: { id: sessionId, expiresAt: expires },
      update: { expiresAt: expires },
    });
    // A token that has expired anyway needs no record.
    await client().revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  },

  async isSessionRevoked(sessionId: string): Promise<boolean> {
    const row = await client().revokedSession.findUnique({ where: { id: sessionId } });
    return row !== null && row.expiresAt.getTime() > Date.now();
  },

  async recordAudit(entry): Promise<AuditLog> {
    return writeAudit(client(), entry);
  },

  async allCompanies(): Promise<Company[]> {
    const rows = await client().company.findMany({
      where: { deletedAt: null },
      include: { location: true },
    });
    return rows.map(mapCompany).sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },

  async allProducts(): Promise<Product[]> {
    const rows = await client().product.findMany({
      where: { deletedAt: null },
      include: { application: true, category: true },
    });
    return rows.map(mapProduct).sort((a, b) => compareValues(a.name, b.name) || bySlug(a, b));
  },
};
