import { z } from 'zod';
import {
  COMPANY_SORT_KEYS,
  PRODUCT_SORT_KEYS,
  PRODUCT_STATUSES,
  ROUTE_INPUT_ROLES,
  STRUCTURE_SEARCH_MODES,
} from './types';
import type {
  CompanyQuery,
  EquipmentKey,
  ProductQuery,
  RouteInputRole,
  StructureQuery,
  StructureSearchMode,
} from './types';

/* ════════════════════════════════════════════════════════════════════
   Zod schemas — the single validation source for React Hook Form on the
   client and every API route on the server. Parsing untrusted input
   through these schemas is what keeps injection and type-confusion out
   of the repository layer.
   ════════════════════════════════════════════════════════════════════ */

/** CAS Registry Number: 2–7 digits, 2 digits, 1 check digit. */
export const CAS_PATTERN = /^\d{2,7}-\d{2}-\d$/;

/**
 * Validates the CAS check digit — the last digit equals
 * (Σ position × digit) mod 10, reading right to left from the check digit.
 */
export function isValidCasChecksum(cas: string): boolean {
  if (!CAS_PATTERN.test(cas)) return false;
  const digits = cas.replace(/-/g, '');
  const check = Number(digits.at(-1));
  const body = digits.slice(0, -1).split('').reverse();
  const sum = body.reduce((acc, d, i) => acc + Number(d) * (i + 1), 0);
  return sum % 10 === check;
}

export const casSchema = z
  .string()
  .trim()
  .min(1, 'CAS number is required')
  .max(20, 'Use the CAS format 000000-00-0')
  .regex(CAS_PATTERN, 'Use the CAS format 000000-00-0')
  .refine(isValidCasChecksum, 'CAS check digit does not validate');

/**
 * Hard cap on SMILES / SMARTS input — bounds parse and match cost on the server.
 *
 * Measured, not guessed: RDKit's SMILES parser recurses per atom, and an
 * unbranched chain of ~650 atoms overflows the WASM stack (a trap, not an
 * exception). 400 leaves a 1.5× margin; the longest seeded structure is 57.
 */
export const MAX_STRUCTURE_LENGTH = 400;

/**
 * SMILES — shape check only. Real parsing needs RDKit, which runs on the
 * server: the API canonicalises the structure and returns a 422 on the
 * `smiles` field if it doesn't parse. Empty string clears the structure.
 * An optional CXSMILES extension (` |…|`) is the only whitespace allowed.
 */
export const smilesSchema = z
  .string()
  .trim()
  .max(MAX_STRUCTURE_LENGTH, `SMILES must be ${MAX_STRUCTURE_LENGTH} characters or fewer`)
  .regex(/^(\S+( \|[^|]*\|)?)?$/, 'A SMILES string has no spaces')
  .optional()
  .or(z.literal(''));

export const productStatusSchema = z.enum(
  PRODUCT_STATUSES as [(typeof PRODUCT_STATUSES)[number], ...(typeof PRODUCT_STATUSES)[number][]],
);

/* ── Add Product wizard ─────────────────────────────────────────── */

/*  Input limits: names 200, descriptions 4000, formulas 200, URLs 500, ids 64,
    product codes 60, synonyms 120, arrays 50 items. Synonyms (12) and companies (40)
    keep their tighter caps. Request-body size is limited in the API layer. */
const FORMULA_PATTERN = /^[A-Za-z0-9()·.·\s]*$/;

export const productBasicsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Product name must be at least 2 characters')
    .max(200, 'Product name must be 200 characters or fewer'),
  /** Optional. A blank value clears it on PATCH. */
  shortName: z.string().trim().max(60, 'Short name must be 60 characters or fewer').nullable().optional(),
  casNumber: casSchema,
  smiles: smilesSchema,
  molecularFormula: z
    .string()
    .trim()
    .max(200, 'Molecular formula must be 200 characters or fewer')
    .regex(FORMULA_PATTERN, 'Use element symbols and digits only')
    .optional()
    .or(z.literal('')),
  molecularWeight: z
    .union([z.number(), z.string().max(40)])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return undefined;
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? n : undefined;
    })
    .refine((v) => v === undefined || (v > 0 && v < 100_000), 'Enter a molecular weight between 0 and 100000'),
  applicationId: z.string().trim().min(1, 'Select an application').max(64),
  categoryId: z.string().trim().min(1, 'Select a category').max(64),
  status: productStatusSchema,
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be 4000 characters or fewer')
    .optional()
    .or(z.literal('')),
  synonyms: z
    .array(z.string().trim().min(1).max(120, 'Each synonym must be 120 characters or fewer'))
    .max(12, 'Up to 12 synonyms')
    .optional(),
});

export const productCompanyLinkSchema = z.object({
  companyId: z.string().trim().min(1).max(64),
  productCodes: z
    .array(z.string().trim().min(1).max(60, 'Each product code must be 60 characters or fewer'))
    .min(1, 'At least one product code')
    .max(50, 'Up to 50 product codes'),
  strength: z.string().trim().max(120).optional().or(z.literal('')),
  presentation: z.string().trim().max(160).optional().or(z.literal('')),
  remarks: z.string().trim().max(400).optional().or(z.literal('')),
});

export const productCreateSchema = productBasicsSchema.extend({
  companies: z.array(productCompanyLinkSchema).max(40).optional(),
});

/*  PATCH clears a field with null (an emptied field sends '' and means the same).
    An absent key leaves the stored value alone. Companies are not accepted on
    PATCH: suppliers are changed from the Suppliers tab, so `strict()` refuses the
    key with a 422 that names it. */
const clearableText = (text: z.ZodString) =>
  z.union([text, z.null()]).transform((v) => (v === null || v === '' ? null : v));

const clearableWeight = z
  .union([z.number(), z.string().trim().max(40), z.null()])
  .transform((v) => (v === null || v === '' ? null : typeof v === 'number' ? v : Number(v)))
  .refine(
    (v) => v === null || (Number.isFinite(v) && v > 0 && v < 100_000),
    'Enter a molecular weight between 0 and 100000',
  );

export const productUpdateSchema = productBasicsSchema
  .partial()
  .extend({
    description: clearableText(z.string().trim().max(4000, 'Description must be 4000 characters or fewer')).optional(),
    molecularFormula: clearableText(
      z
        .string()
        .trim()
        .max(200, 'Molecular formula must be 200 characters or fewer')
        .regex(FORMULA_PATTERN, 'Use element symbols and digits only'),
    ).optional(),
    molecularWeight: clearableWeight.optional(),
  })
  .strict();

export type ProductBasicsValues = z.input<typeof productBasicsSchema>;
export type ProductCreateValues = z.infer<typeof productCreateSchema>;

/* ── Synthesis routes ───────────────────────────────────────────── */

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));

export const routeInputSchema = z
  .object({
    role: z.enum(ROUTE_INPUT_ROLES as [RouteInputRole, ...RouteInputRole[]]),
    /** A catalogue product… */
    productId: z.string().trim().min(1).max(64).optional(),
    /** …or an external substance. */
    externalName: optionalText(160),
    externalCas: z
      .string()
      .trim()
      .max(20, 'Use the CAS format 000000-00-0')
      .regex(CAS_PATTERN, 'Use the CAS format 000000-00-0')
      .refine(isValidCasChecksum, 'CAS check digit does not validate')
      .optional()
      .or(z.literal('')),
    externalSmiles: smilesSchema,
    quantity: optionalText(60),
  })
  .refine((input) => Boolean(input.productId) !== Boolean(input.externalName), {
    message: 'Choose a catalogue product or name an external substance — not both',
    path: ['externalName'],
  });

export const routeSchema = z
  .object({
    name: z.string().trim().min(2, 'Route name must be at least 2 characters').max(120),
    isPreferred: z.boolean().default(false),
    reviewStatus: z.enum(['unreviewed', 'reviewed']).default('unreviewed'),
    notes: optionalText(1000),
    inputs: z.array(routeInputSchema).min(1, 'Add at least one input').max(30, 'Up to 30 inputs per route'),
  })
  .refine(
    (route) => {
      const ids = route.inputs.map((i) => i.productId).filter(Boolean);
      return new Set(ids).size === ids.length;
    },
    { message: 'Each catalogue product can appear only once in a route', path: ['inputs'] },
  );

export type RouteValues = z.input<typeof routeSchema>;

/* ── Company ────────────────────────────────────────────────────── */

/** The latest year a company can have been established: the current UTC year, read when the process starts. */
const CURRENT_YEAR = new Date().getUTCFullYear();

/**
 * A headcount is required on create and optional on PATCH. A blank or null value
 * is refused, never stored as 0: z.coerce.number() would turn both into 0.
 */
const headcount = (label: string, max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: `Enter the ${label}` })
      .int('Enter a whole number')
      .min(0, 'Cannot be negative')
      .max(max, `Enter a number up to ${max}`),
  );

/** Web addresses only: http or https. javascript: and data: links are refused here, so they never reach an href. */
const webUrl = z
  .string()
  .trim()
  .max(500, 'Website must be 500 characters or fewer')
  .pipe(z.url({ protocol: /^https?$/, error: 'Enter a valid URL (http or https)' }));

export const companySchema = z.object({
  name: z.string().trim().min(2, 'Company name is required').max(160),
  /** Optional. A blank value clears it on PATCH. */
  shortName: z.string().trim().max(60, 'Short name must be 60 characters or fewer').nullable().optional(),
  locationId: z.string().trim().min(1, 'Select a location').max(64),
  chemicalStaff: headcount('chemical staff count', 100_000),
  phdCount: headcount('PhD count', 10_000),
  established: z.coerce
    .number()
    .int()
    .min(1800, 'Enter a year after 1800')
    .max(CURRENT_YEAR, `Enter a year up to ${CURRENT_YEAR}`),
  capital: z.string().trim().max(60).optional().or(z.literal('')),
  strength: z.string().trim().max(240).optional().or(z.literal('')),
  presentation: z.string().trim().max(240).optional().or(z.literal('')),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  website: webUrl.optional().or(z.literal('')),
  contactEmail: z
    .string()
    .trim()
    .max(254, 'Email must be 254 characters or fewer')
    .email('Enter a valid email')
    .optional()
    .or(z.literal('')),
});

export type CompanyValues = z.infer<typeof companySchema>;

/* ── Auth ───────────────────────────────────────────────────────── */

export const signInSchema = z.object({
  email: z.string().trim().max(254, 'Enter a valid email address').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password').max(256, 'Password must be 256 characters or fewer'),
});

/* ── Bulk operations ────────────────────────────────────────────── */

const bulkId = z.string().trim().min(1).max(64);

/*  The 500-row cap stays: a selection can span paginated lists, and a 50-item cap
    would refuse legitimate bulk edits. The products table gates its bulk bar on this number. */
export const BULK_ID_LIMIT = 500;
const bulkIdsLimit = `Bulk actions work on up to ${BULK_ID_LIMIT} rows at a time`;

export const bulkIdsSchema = z.object({
  ids: z.array(bulkId).min(1, 'Select at least one row').max(BULK_ID_LIMIT, bulkIdsLimit),
});

export const bulkEditSchema = z.object({
  ids: z.array(bulkId).min(1).max(BULK_ID_LIMIT, bulkIdsLimit),
  patch: z
    .object({
      status: productStatusSchema.optional(),
      applicationId: z.string().trim().min(1).max(64).optional(),
      categoryId: z.string().trim().min(1).max(64).optional(),
    })
    .refine((p) => Object.values(p).some(Boolean), 'Choose at least one field to change'),
});

/* ── Query-string parsing ───────────────────────────────────────── */

function multi(params: URLSearchParams, key: string): string[] | undefined {
  const values = params.getAll(key).flatMap((v) => v.split(',')).filter(Boolean);
  return values.length ? values : undefined;
}

function int(params: URLSearchParams, key: string, fallback?: number): number | undefined {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * The `sort` parameter, checked against the list's own keys. "relevance" and an
 * empty value both mean no sort: the repository then uses its match-score order.
 * Any other key throws a ZodError on `sort`, which the API maps to a 422.
 */
function sortKey<K extends string>(keys: readonly [K, ...K[]], raw: string | null): K | undefined {
  const value = raw === null || raw === '' || raw === 'relevance' ? undefined : raw;
  return z.object({ sort: z.enum(keys).optional() }).parse({ sort: value }).sort;
}

/** Parses a product list/search query string into a typed, bounded query. */
export function parseProductQuery(params: URLSearchParams): ProductQuery {
  const status = multi(params, 'status')?.filter((s): s is (typeof PRODUCT_STATUSES)[number] =>
    (PRODUCT_STATUSES as string[]).includes(s),
  );

  return {
    q: params.get('q')?.slice(0, 200) ?? undefined,
    status,
    applicationId: multi(params, 'application'),
    categoryId: multi(params, 'category'),
    companyId: multi(params, 'company'),
    locationId: multi(params, 'location'),
    equipment: multi(params, 'equipment') as EquipmentKey[] | undefined,
    sort: sortKey(PRODUCT_SORT_KEYS, params.get('sort')),
    dir: params.get('dir') === 'desc' ? 'desc' : params.get('dir') === 'asc' ? 'asc' : undefined,
    page: int(params, 'page', 1),
    pageSize: Math.min(200, int(params, 'pageSize', 25) ?? 25),
  };
}

/* ── Structure search ───────────────────────────────────────────── */

export const structureQuerySchema = z.object({
  mode: z.enum(STRUCTURE_SEARCH_MODES as [StructureSearchMode, ...StructureSearchMode[]]),
  query: z
    .string()
    .trim()
    .min(1, 'Enter a structure to search for')
    .max(MAX_STRUCTURE_LENGTH, `Structure queries must be ${MAX_STRUCTURE_LENGTH} characters or fewer`),
  threshold: z.coerce.number().min(0.1).max(1).default(0.5),
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

/**
 * Reads a structure search from a query string: `mode` + `q` (+ `threshold`),
 * plus the same facet filters as text search. Returns null for a text
 * search or an empty query — callers fall back to `parseProductQuery`.
 * Throws ZodError for a malformed structure query (→ 422).
 */
export function parseStructureQuery(params: URLSearchParams): StructureQuery | null {
  const mode = params.get('mode');
  const q = params.get('q')?.trim();
  if (!mode || mode === 'text' || !q) return null;

  // An emptied box is "not set": the default applies, not a 422.
  const parsed = structureQuerySchema.parse({
    mode,
    query: q,
    threshold: params.get('threshold') || undefined,
    limit: params.get('limit') || undefined,
  });
  const { status, applicationId, categoryId, companyId, locationId, equipment } = parseProductQuery(params);
  return { ...parsed, filters: { status, applicationId, categoryId, companyId, locationId, equipment } };
}

/** Parses a company list query string into a typed, bounded query. */
export function parseCompanyQuery(params: URLSearchParams): CompanyQuery {
  return {
    q: params.get('q')?.slice(0, 200) ?? undefined,
    locationId: multi(params, 'location'),
    equipment: multi(params, 'equipment') as EquipmentKey[] | undefined,
    minStaff: int(params, 'minStaff'),
    sort: sortKey(COMPANY_SORT_KEYS, params.get('sort')),
    dir: params.get('dir') === 'desc' ? 'desc' : params.get('dir') === 'asc' ? 'asc' : undefined,
    page: int(params, 'page', 1),
    pageSize: Math.min(200, int(params, 'pageSize', 25) ?? 25),
  };
}
