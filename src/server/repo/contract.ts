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
  RouteInput,
  RouteReviewStatus,
  SearchHit,
  StructureQuery,
  StructureSearchResult,
  SynthesisRouteView,
  User,
  WhereUsedEntry,
} from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   Repository contract.

   Every read and write in ASTRA goes through this interface. Two
   adapters implement it — `memory` (default, zero setup) and `prisma`
   (PostgreSQL). Nothing above this layer knows which is active.
   ════════════════════════════════════════════════════════════════════ */

export interface ProductInput {
  name: string;
  /** Optional short form of the name. Blank or null means none. */
  shortName?: string | null;
  casNumber: string;
  /**
   * Canonical SMILES and its InChIKey — set by the API layer via
   * `resolveStructureInput()`, never straight from user input. Empty
   * string clears the structure; undefined leaves it unchanged.
   */
  smiles?: string;
  inchiKey?: string;
  molecularFormula?: string;
  molecularWeight?: number;
  applicationId: string;
  categoryId: string;
  status: Product['status'];
  description?: string;
  synonyms?: string[];
  /** Company links created alongside the product (wizard step 2). */
  companies?: Array<{
    companyId: string;
    productCodes: string[];
    strength?: string;
    presentation?: string;
    remarks?: string;
  }>;
}

/**
 * What an update may change. `null` clears description, molecularFormula or
 * molecularWeight (decision D7); an absent key leaves the stored value alone.
 * Names never change the slug: an existing slug stays (decision D8).
 */
export type ProductPatch = Omit<Partial<ProductInput>, 'description' | 'molecularFormula' | 'molecularWeight'> & {
  description?: string | null;
  molecularFormula?: string | null;
  molecularWeight?: number | null;
};

export interface CompanyInput {
  name: string;
  /** Optional short form of the name. Blank or null means none. */
  shortName?: string | null;
  locationId: string;
  chemicalStaff: number;
  phdCount: number;
  established: number;
  capital?: string;
  strength?: string;
  presentation?: string;
  remarks?: string;
  website?: string;
  contactEmail?: string;
}

/** The fields a bulk edit may change. */
export type BulkProductPatch = Pick<ProductPatch, 'status' | 'applicationId' | 'categoryId'>;

/** What a route write carries. Inputs are replaced wholesale on update. */
export interface RouteWriteInput {
  name: string;
  isPreferred: boolean;
  reviewStatus: RouteReviewStatus;
  notes?: string;
  /** External SMILES already canonicalised by the API layer. */
  inputs: Array<Omit<RouteInput, 'id' | 'routeId' | 'sortOrder'>>;
}

export interface Actor {
  id: string;
  name: string;
}

export interface Repository {
  /* Products */
  listProducts(query: ProductQuery): Promise<Paginated<ProductRow>>;
  getProduct(idOrSlug: string): Promise<ProductRow | null>;
  getProductCompanies(productId: string): Promise<ProductCompanyRow[]>;
  /**
   * Throws a field error (→ 422) when the application, category or a supplier
   * id is unknown or the supplier is listed twice, or when another active
   * product already holds the CAS number (decisions D9, D10). Slugs are
   * allocated unique across all rows, including soft-deleted ones (D8).
   */
  createProduct(input: ProductInput, actor: Actor): Promise<ProductRow>;
  /**
   * Creates several products in one all-or-nothing write. Every row is checked
   * first with the same rules as createProduct, and CAS numbers must also be
   * unique within the batch. A failing batch writes nothing and throws one
   * ZodError with an issue for each failing field; each path starts with the
   * row index, for example "3.casNumber". Returns the created rows in input order.
   */
  createProducts(rows: ProductInput[], actor: Actor): Promise<ProductRow[]>;
  updateProduct(id: string, input: ProductPatch, actor: Actor): Promise<ProductRow | null>;
  /**
   * Applies one patch to every listed product, all or nothing. `changed` counts
   * the live products whose stored values differ after the write, compared with
   * before it. Missing or soft-deleted ids are not counted, and neither are rows
   * that already held the new values.
   */
  updateProducts(ids: string[], input: BulkProductPatch, actor: Actor): Promise<{ changed: number }>;
  deleteProducts(ids: string[], actor: Actor): Promise<number>;

  /* Companies */
  listCompanies(query: CompanyQuery): Promise<Paginated<CompanyRow>>;
  getCompany(idOrSlug: string): Promise<CompanyRow | null>;
  getCompanyEquipment(companyId: string): Promise<CompanyEquipment[]>;
  getCompanyProducts(companyId: string): Promise<ProductRow[]>;
  /** Throws a field error (→ 422) for an unknown locationId. Slugs are unique across all rows (D8). */
  createCompany(input: CompanyInput, actor: Actor): Promise<CompanyRow>;
  /** An empty string clears an optional text field. An unknown locationId is a 422 (D10). */
  updateCompany(id: string, input: Partial<CompanyInput>, actor: Actor): Promise<CompanyRow | null>;
  deleteCompanies(ids: string[], actor: Actor): Promise<number>;

  /* Search */
  search(q: string, opts?: { limit?: number; types?: SearchHit['type'][] }): Promise<SearchHit[]>;
  /**
   * Substructure / similarity / exact search over product structures.
   * Throws ZodError (→ 422) when the query doesn't parse for its mode.
   */
  structureSearch(query: StructureQuery): Promise<StructureSearchResult>;

  /* Synthesis */
  /** Routes that make this product, preferred first. */
  listRoutes(productId: string): Promise<SynthesisRouteView[]>;
  /** Products made from this one, directly or through intermediates; shortest chain per product. */
  getWhereUsed(productId: string, opts?: { maxDepth?: number }): Promise<WhereUsedEntry[]>;
  /**
   * Null if the product doesn't exist. Throws a field error (→ 422) for an
   * input that isn't an active catalogue product, or a route that would
   * form a loop. Setting isPreferred clears it on the product's other routes.
   */
  createRoute(productId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null>;
  updateRoute(routeId: string, input: RouteWriteInput, actor: Actor): Promise<SynthesisRouteView | null>;
  deleteRoute(routeId: string, actor: Actor): Promise<boolean>;

  /* Analytics */
  /** Every count excludes soft-deleted products and companies. The trend ends at the newest live product (D12). */
  dashboard(): Promise<DashboardMetrics>;
  equipmentCoverage(): Promise<Array<{ key: EquipmentKey; name: string; companies: number; pct: number }>>;
  /** Live product and company counts, for the shell. */
  catalogueCounts(): Promise<{ products: number; companies: number }>;

  /* Supporting entities */
  listAuditLogs(limit?: number): Promise<AuditLog[]>;
  /** One page of the audit trail, newest first. `entityId` limits it to one record. */
  pageAuditLogs(query: { page: number; pageSize: number; entityId?: string }): Promise<Paginated<AuditLog>>;
  listEntityAuditLogs(entityId: string, limit?: number): Promise<AuditLog[]>;
  /** Empty when the scope names neither a product nor a company. */
  listDocuments(scope: { productId?: string; companyId?: string }): Promise<DocumentRecord[]>;
  listUsers(): Promise<User[]>;
  getUserByEmail(email: string): Promise<User | null>;
  recordAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<AuditLog>;
  /** Signs a session out: its id is refused until `expiresAt`, when its token would have expired anyway. */
  revokeSession(sessionId: string, expiresAt: string): Promise<void>;
  /** True when the session was signed out and its token has not yet expired. */
  isSessionRevoked(sessionId: string): Promise<boolean>;

  /** Raw access for report generation. */
  allCompanies(): Promise<Company[]>;
  allProducts(): Promise<Product[]>;
}
