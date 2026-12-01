/* ════════════════════════════════════════════════════════════════════
   ASTRA domain model.

   These types are the contract between the repository layer, the API
   routes and the UI. They mirror prisma/schema.prisma exactly — the
   in-memory adapter and the Prisma adapter both return these shapes, so
   swapping the data source changes nothing above the repository.
   ════════════════════════════════════════════════════════════════════ */

export type ProductStatus = 'Commercial' | 'Development' | 'Pilot' | 'Discontinued';

export const PRODUCT_STATUSES: ProductStatus[] = ['Commercial', 'Development', 'Pilot', 'Discontinued'];

export type Role = 'ADMIN' | 'MANAGER' | 'ANALYST' | 'VIEWER';

export const ROLES: Role[] = ['ADMIN', 'MANAGER', 'ANALYST', 'VIEWER'];

/** Every capability the RBAC layer knows about. */
export type Permission =
  | 'product:read'
  | 'product:create'
  | 'product:update'
  | 'product:delete'
  | 'company:read'
  | 'company:create'
  | 'company:update'
  | 'company:delete'
  | 'report:read'
  | 'report:export'
  | 'settings:read'
  | 'settings:manage'
  | 'audit:read'
  | 'user:manage';

export interface MasterRecord {
  id: string;
  name: string;
  slug: string;
  description?: string;
  /** Display order in pickers. */
  sortOrder: number;
  active: boolean;
}

/** applications master. */
export interface Application extends MasterRecord {
  /** Domain colour key used for badges and charts. */
  colorKey: 'pharma' | 'agro' | 'polymer' | 'specialty' | 'electronic' | 'dye';
}

/** product_categories master. */
export type ProductCategory = MasterRecord;

/** company_locations master. */
export interface Location extends MasterRecord {
  state: string;
  country: string;
  region: string;
}

/** equipment_master — the canonical capability list. */
export interface EquipmentMaster {
  id: string;
  key: EquipmentKey;
  name: string;
  /** Grouping used on the Equipment tab. */
  group: 'Reaction' | 'Isolation' | 'Analytical' | 'Scale-up' | 'Infrastructure';
  /** How the value should be read: a count, a free-text spec, or yes/no. */
  valueType: 'count' | 'spec' | 'boolean';
  unit?: string;
  sortOrder: number;
}

export type EquipmentKey =
  | 'hoods'
  | 'autoclave'
  | 'flowChemistry'
  | 'kiloLab'
  | 'rotavapor'
  | 'openReaction'
  | 'hplc'
  | 'gc'
  | 'ms'
  | 'prepHplc'
  | 'nmr'
  | 'pilotPlant'
  | 'incineration'
  | 'hydrogenation'
  | 'cryoReactor';

/** company_equipment — one row per company per capability. */
export interface CompanyEquipment {
  id: string;
  companyId: string;
  equipmentKey: EquipmentKey;
  available: boolean;
  /** Numeric count where valueType === 'count'. */
  count?: number;
  /** Free-text specification, e.g. "500 mL, 2 L". */
  specification?: string;
  /** Working capacity, e.g. "100 L Glass". */
  capacity?: string;
  remarks?: string;
}

export interface Company {
  id: string;
  name: string;
  /** Optional short form of the name, shown in lists and exports. */
  shortName?: string;
  slug: string;
  locationId: string;
  /** Denormalised for list rendering; always kept in sync by the repo. */
  locationName: string;
  chemicalStaff: number;
  phdCount: number;
  established: number;
  /** Free-text capital / investment figure, e.g. "$1M". */
  capital?: string;
  /** Headline capability, e.g. "Flow Chemistry". */
  strength?: string;
  /** How material is presented / packed. */
  presentation?: string;
  remarks?: string;
  website?: string;
  contactEmail?: string;
  /** ISO date. */
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Product {
  id: string;
  name: string;
  /** Optional short form of the name, shown in lists and exports. */
  shortName?: string;
  slug: string;
  casNumber: string;
  /**
   * RDKit canonical SMILES. For a solution or formulation this is the
   * active substance. Absent (or empty) when no structure is recorded —
   * e.g. organometallic precatalysts that SMILES represents poorly.
   */
  smiles?: string;
  /** Standard InChIKey derived from `smiles` — structure identity. */
  inchiKey?: string;
  molecularFormula?: string;
  molecularWeight?: number;
  applicationId: string;
  applicationName: string;
  categoryId: string;
  categoryName: string;
  status: ProductStatus;
  description?: string;
  /** Synonyms and trade names — searchable. */
  synonyms: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

/** product_company join — a product available from a company. */
export interface ProductCompany {
  id: string;
  productId: string;
  companyId: string;
  /** Internal codes, e.g. ["PR-001"]. */
  productCodes: string[];
  strength?: string;
  presentation?: string;
  capital?: string;
  remarks?: string;
  status: ProductStatus;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  title?: string;
  active: boolean;
  lastActiveAt?: string;
  createdAt: string;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'EXPORT' | 'LOGIN';

export interface AuditLog {
  id: string;
  action: AuditAction;
  entity: 'product' | 'company' | 'user' | 'master' | 'report' | 'session';
  entityId: string;
  entityLabel: string;
  actorId: string;
  actorName: string;
  summary: string;
  /** JSON diff of changed fields. */
  changes?: Record<string, { from: unknown; to: unknown }>;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  productId?: string;
  companyId?: string;
  name: string;
  kind: 'COA' | 'MSDS' | 'Spec Sheet' | 'Audit Report' | 'NDA' | 'Process Flow';
  sizeKb: number;
  version: number;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
}

/* ── Synthesis ──────────────────────────────────────────────────── */

export type RouteInputRole = 'building-block' | 'reagent' | 'catalyst' | 'solvent';

export const ROUTE_INPUT_ROLES: RouteInputRole[] = ['building-block', 'reagent', 'catalyst', 'solvent'];

/** Seeded or newly entered routes start unreviewed; a chemist marks them reviewed. */
export type RouteReviewStatus = 'unreviewed' | 'reviewed';

/**
 * One input to a synthesis route. Either a catalogue product
 * (`productId`) or an external substance described by name / CAS /
 * SMILES — most real precursors are not ASTRA products.
 */
export interface RouteInput {
  id: string;
  routeId: string;
  role: RouteInputRole;
  sortOrder: number;
  productId?: string;
  externalName?: string;
  externalCas?: string;
  /** Canonical SMILES, set by the API like Product.smiles. */
  externalSmiles?: string;
  /** Free text, e.g. "1.05 eq". */
  quantity?: string;
}

/** synthesis_routes — one way to make a product. A product may have several. */
export interface SynthesisRoute {
  id: string;
  /** The product this route makes. */
  productId: string;
  name: string;
  /** At most one preferred route per product. */
  isPreferred: boolean;
  reviewStatus: RouteReviewStatus;
  notes?: string;
  inputs: RouteInput[];
  createdAt: string;
  updatedAt: string;
  /** Soft delete — business records are never hard-deleted. */
  deletedAt?: string | null;
}

/** A catalogue product as shown inside a route or a where-used list. */
export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  casNumber: string;
  smiles?: string;
  status: ProductStatus;
  /** Suppliers mapped to it — the single-source risk signal. */
  companyCount: number;
  /** Soft-deleted since the route was recorded. */
  deleted: boolean;
}

export interface RouteInputView extends RouteInput {
  product?: ProductSummary;
}

export interface SynthesisRouteView extends Omit<SynthesisRoute, 'inputs'> {
  inputs: RouteInputView[];
}

/** A product made, directly or through intermediates, from the queried product. */
export interface WhereUsedEntry {
  product: ProductSummary;
  /** 1 = a route for this product uses the queried product directly. */
  depth: number;
  routeId: string;
  routeName: string;
  /** Role of the nearest link in the chain (the input used by this product's route). */
  role: RouteInputRole;
  /** Intermediate products from the queried product to this one, in order. Empty at depth 1. */
  via: Array<{ id: string; name: string; slug: string }>;
}

/* ── View models ────────────────────────────────────────────────── */

/** A product joined with its company availability — the list/table row. */
export interface ProductRow extends Product {
  companyCount: number;
  companies: Array<Pick<Company, 'id' | 'name' | 'slug' | 'locationName'>>;
}

/** A company row on a product's Companies tab — the widest table in ASTRA. */
export interface ProductCompanyRow {
  linkId: string;
  company: Company;
  equipment: Record<EquipmentKey, CompanyEquipment | undefined>;
  productCodes: string[];
  strength?: string;
  presentation?: string;
  capital?: string;
  remarks?: string;
  status: ProductStatus;
}

export interface CompanyRow extends Company {
  productCount: number;
  equipmentCount: number;
}

/* ── Query contracts ────────────────────────────────────────────── */

/**
 * Sort keys each list accepts. parseProductQuery and parseCompanyQuery refuse
 * any other key with a 422, and both repository adapters sort by these keys only.
 */
export const PRODUCT_SORT_KEYS = ['name', 'casNumber', 'status', 'createdAt', 'updatedAt', 'companyCount'] as const;
export const COMPANY_SORT_KEYS = ['name', 'chemicalStaff', 'phdCount', 'established', 'createdAt', 'updatedAt'] as const;

export type ProductSortKey = (typeof PRODUCT_SORT_KEYS)[number];
export type CompanySortKey = (typeof COMPANY_SORT_KEYS)[number];

export interface ProductQuery {
  q?: string;
  status?: ProductStatus[];
  applicationId?: string[];
  categoryId?: string[];
  companyId?: string[];
  locationId?: string[];
  equipment?: EquipmentKey[];
  sort?: ProductSortKey;
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface CompanyQuery {
  q?: string;
  locationId?: string[];
  equipment?: EquipmentKey[];
  minStaff?: number;
  sort?: CompanySortKey;
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** A single hit from the unified search engine. */
export interface SearchHit {
  type: 'product' | 'company' | 'application' | 'location';
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  /** Which field produced the match, for the "matched on" hint. */
  matchedField: string;
  matchedValue: string;
  score: number;
  href: string;
}

/* ── Structure search ───────────────────────────────────────────── */

export type StructureSearchMode = 'substructure' | 'similarity' | 'exact';

export const STRUCTURE_SEARCH_MODES: StructureSearchMode[] = ['substructure', 'similarity', 'exact'];

export interface StructureQuery {
  mode: StructureSearchMode;
  /** SMILES (all modes) or SMARTS (substructure only). */
  query: string;
  /** Minimum Tanimoto similarity, 0–1. Similarity mode only. */
  threshold?: number;
  limit?: number;
  /** The same facet filters as text search, applied before structure matching. */
  filters?: Pick<ProductQuery, 'status' | 'applicationId' | 'categoryId' | 'companyId' | 'locationId' | 'equipment'>;
}

export interface StructureHit {
  product: ProductRow;
  /**
   * 0–1, higher is better. Substructure: share of the product's heavy
   * atoms covered by the query. Similarity: Tanimoto (Morgan r=2, 2048
   * bits). Exact: 1 for an identical InChIKey, 0.9 for same connectivity.
   */
  score: number;
  matchKind: 'exact' | 'connectivity' | 'substructure' | 'similar';
  /** Atoms and bonds matched by a substructure query, for highlighting. */
  highlight?: { atoms: number[]; bonds: number[] };
}

export interface StructureSearchResult {
  mode: StructureSearchMode;
  /** How the query text was read. */
  interpretedAs: 'SMILES' | 'SMARTS';
  /** Canonical form of the query, when it parsed as SMILES. */
  canonicalQuery?: string;
  hits: StructureHit[];
  /** Hits before `limit` was applied. */
  total: number;
  /** Products in scope that have a structure, i.e. were actually compared. */
  searched: number;
  /** Products in scope without a recorded structure — invisible to structure search. */
  withoutStructure: number;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: Partial<ProductQuery>;
  ownerId: string;
  createdAt: string;
}

/* ── Analytics contracts ────────────────────────────────────────── */

export interface CountBucket {
  key: string;
  label: string;
  value: number;
  colorKey?: string;
}

export interface DashboardMetrics {
  totalProducts: number;
  commercialProducts: number;
  developmentProducts: number;
  pilotProducts: number;
  totalCompanies: number;
  totalLocations: number;
  totalApplications: number;
  totalLinks: number;
  avgCompaniesPerProduct: number;
  productsAddedLast30d: number;
  byApplication: CountBucket[];
  byStatus: CountBucket[];
  byCity: CountBucket[];
  byCategory: CountBucket[];
  topCompanies: CountBucket[];
  equipmentAvailability: CountBucket[];
  monthlyAdditions: Array<{ month: string; products: number; companies: number }>;
  recentProducts: ProductRow[];
  recentActivity: AuditLog[];
}
