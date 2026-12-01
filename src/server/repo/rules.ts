import 'server-only';
import { ZodError } from 'zod';
import type { AuditLog, Product } from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   Write rules shared by both adapters (decisions D9 and D10).

   Each adapter supplies lookups over its own storage. The checks, the
   messages and the field paths are defined here once, so the two backends
   reject the same input the same way, with a 422 on the offending field.

   The checks return issues rather than throwing, so a batch can report every
   failing row at once. One ZodError carries them all; handleError maps each
   issue to its field. A batch prefixes each path with the row index.
   ════════════════════════════════════════════════════════════════════ */

export type FieldChanges = NonNullable<AuditLog['changes']>;

/** The issue list a ZodError carries (zod 4). */
export type RuleIssues = ConstructorParameters<typeof ZodError>[0];
export type RuleIssue = RuleIssues[number];
type Path = Array<string | number>;

/** One 422 field issue. */
export function ruleIssue(path: Path, message: string): RuleIssue {
  return { code: 'custom', path, message, input: undefined } as RuleIssue;
}

/** Throws one ZodError carrying every issue, or does nothing when there are none. */
export function throwIssues(issues: RuleIssues): void {
  if (issues.length) throw new ZodError(issues);
}

export interface ProductRefLookup {
  hasApplication(id: string): Promise<boolean>;
  hasCategory(id: string): Promise<boolean>;
  /** A supplier that is not soft-deleted. */
  hasLiveCompany(id: string): Promise<boolean>;
}

export interface ProductRefs {
  applicationId?: string;
  categoryId?: string;
  companies?: Array<{ companyId: string }>;
}

/** Issues for a product's application, category and suppliers. `row` prefixes the paths in a batch. */
export async function productRefIssues(lookup: ProductRefLookup, refs: ProductRefs, row: Path = []): Promise<RuleIssues> {
  const issues: RuleIssue[] = [];
  if (refs.applicationId !== undefined && !(await lookup.hasApplication(refs.applicationId))) {
    issues.push(ruleIssue([...row, 'applicationId'], 'Choose an application from the list'));
  }
  if (refs.categoryId !== undefined && !(await lookup.hasCategory(refs.categoryId))) {
    issues.push(ruleIssue([...row, 'categoryId'], 'Choose a category from the list'));
  }
  const seen = new Set<string>();
  for (const [index, link] of (refs.companies ?? []).entries()) {
    const path = [...row, 'companies', index, 'companyId'];
    if (!(await lookup.hasLiveCompany(link.companyId))) {
      issues.push(ruleIssue(path, 'Choose a supplier from the list'));
    } else if (seen.has(link.companyId)) {
      issues.push(ruleIssue(path, 'This supplier is listed more than once'));
    }
    seen.add(link.companyId);
  }
  return issues;
}

export interface LocationLookup {
  hasLocation(id: string): Promise<boolean>;
}

export async function locationIssues(lookup: LocationLookup, refs: { locationId?: string }): Promise<RuleIssues> {
  if (refs.locationId !== undefined && !(await lookup.hasLocation(refs.locationId))) {
    return [ruleIssue(['locationId'], 'Choose a location from the list')];
  }
  return [];
}

export interface CasLookup {
  /** Name of the active (not soft-deleted) product holding this CAS number, other than `exceptId`. */
  activeHolder(casNumber: string, exceptId?: string): Promise<string | null>;
}

/** CAS numbers are unique among active products (D9). Soft-deleted products do not hold one. */
export async function casIssues(
  lookup: CasLookup,
  casNumber: string | undefined,
  exceptId?: string,
  row: Path = [],
): Promise<RuleIssues> {
  if (casNumber === undefined) return [];
  const holder = await lookup.activeHolder(casNumber, exceptId);
  return holder ? [ruleIssue([...row, 'casNumber'], `CAS number ${casNumber} is already used by ${holder}`)] : [];
}

/* Single-record checks: each throws one ZodError with every issue it finds. */

export async function assertProductRefs(lookup: ProductRefLookup, refs: ProductRefs): Promise<void> {
  throwIssues(await productRefIssues(lookup, refs));
}

export async function assertCompanyRefs(lookup: LocationLookup, refs: { locationId?: string }): Promise<void> {
  throwIssues(await locationIssues(lookup, refs));
}

export async function assertCasAvailable(lookup: CasLookup, casNumber: string | undefined, exceptId?: string): Promise<void> {
  throwIssues(await casIssues(lookup, casNumber, exceptId));
}

/** The stored values of a product, compared before and after a write. Both adapters build this from the same fields. */
export function storedProductValues(
  p: Pick<
    Product,
    'name' | 'casNumber' | 'smiles' | 'inchiKey' | 'molecularFormula' | 'molecularWeight' | 'description' | 'status' | 'applicationId' | 'categoryId' | 'synonyms'
  >,
): Record<string, unknown> {
  return {
    name: p.name,
    casNumber: p.casNumber,
    smiles: p.smiles ?? null,
    inchiKey: p.inchiKey ?? null,
    molecularFormula: p.molecularFormula ?? null,
    molecularWeight: p.molecularWeight ?? null,
    description: p.description ?? null,
    status: p.status,
    applicationId: p.applicationId,
    categoryId: p.categoryId,
    synonyms: p.synonyms,
  };
}

/** Two values are the same for audit purposes. Arrays compare by content; null, undefined and '' are one empty value. */
export function sameValue(a: unknown, b: unknown): boolean {
  const empty = (v: unknown) => v === undefined || v === null || v === '';
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

/** Records one changed field. Empty values are written as null, so both adapters store the same diff. */
export function noteChange(changes: FieldChanges, field: string, from: unknown, to: unknown): void {
  changes[field] = { from: from === undefined || from === '' ? null : from, to: to === undefined || to === '' ? null : to };
}

/** Product codes for a supplier link. A link always has at least one code, as the memory adapter has always made it. */
export function linkProductCodes(codes: string[] | undefined, index: number): string[] {
  return codes?.length ? codes : [`PR-${String(900 + index).padStart(3, '0')}`];
}
