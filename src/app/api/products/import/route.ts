import type { NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { created, fail, ok, readJson, route } from '@/server/api';
import { currentActor, requirePermission } from '@/server/auth';
import { repo } from '@/server/repo';
import type { ProductInput } from '@/server/repo/contract';
import { resolveStructureInput } from '@/server/chem/structure-input';
import { productCreateSchema } from '@/lib/validation';
import { MAX_IMPORT_ROWS, importRowFromRecord, type ImportRecord } from '@/lib/product-import';

export const dynamic = 'force-dynamic';

const importRequestSchema = z.object({
  records: z
    .array(z.record(z.string().max(120), z.string().max(4000)))
    .min(1, 'The file has no data rows')
    .max(MAX_IMPORT_ROWS, `Import up to ${MAX_IMPORT_ROWS} rows at a time`),
  /** false checks the rows and returns the issues; true imports them only if every row passes. */
  commit: z.boolean().default(false),
});

interface CheckedRow {
  issues: string[];
  /** Present only for a row with no issues. */
  product?: ProductInput;
}

/**
 * Checks every row the way POST /api/products does, plus the two checks
 * only the server can make: the structure (RDKit) and a CAS number already
 * used by an active product or by an earlier row of the same file.
 */
async function checkRows(records: ImportRecord[]): Promise<CheckedRow[]> {
  const holders = new Map<string, string>();
  for (const product of await repo.allProducts()) holders.set(product.casNumber, product.name);
  const firstRowFor = new Map<string, number>();

  const checked: CheckedRow[] = [];
  for (const [index, record] of records.entries()) {
    const row = importRowFromRecord(record);
    const issues = row.masterIssues.map((issue) => issue.message);
    const reported = new Set<string>(row.masterIssues.map((issue) => issue.field));

    const parsed = productCreateSchema.safeParse(row.input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (!reported.has(String(issue.path[0] ?? ''))) issues.push(issue.message);
      }
    }

    let structure: { smiles?: string; inchiKey?: string } = {};
    if (parsed.success && parsed.data.smiles) {
      try {
        structure = await resolveStructureInput(parsed.data.smiles);
      } catch (error) {
        if (!(error instanceof ZodError)) throw error;
        issues.push(error.issues[0]?.message ?? 'Not a valid structure');
      }
    }

    if (parsed.success) {
      const cas = parsed.data.casNumber;
      const earlier = firstRowFor.get(cas);
      if (earlier !== undefined) issues.push(`CAS number is also on row ${earlier + 2} of this file`);
      else firstRowFor.set(cas, index);
      const holder = holders.get(cas);
      if (holder) issues.push(`CAS number is already used by ${holder}`);
    }

    if (!parsed.success || issues.length > 0) {
      checked.push({ issues: issues.length > 0 ? issues : ['This row is not valid'] });
    } else {
      checked.push({
        issues,
        product: {
          ...parsed.data,
          ...structure,
          molecularFormula: parsed.data.molecularFormula || undefined,
          description: parsed.data.description || undefined,
        },
      });
    }
  }
  return checked;
}

/** POST /api/products/import — checks every CSV row; with commit, creates them all or none. */
export const POST = route(async (request: NextRequest) => {
  await requirePermission('product:create');
  const { records, commit } = importRequestSchema.parse(await readJson(request));
  const checked = await checkRows(records);
  const rows = checked.map((row) => ({ issues: row.issues }));
  const failing = checked.filter((row) => row.issues.length > 0).length;

  if (!commit) return ok({ ready: checked.length - failing, rows });

  if (failing > 0) {
    return fail(`${failing} ${failing === 1 ? 'row needs' : 'rows need'} fixing. Nothing was imported.`, 422, {
      rows,
    });
  }

  const actor = await currentActor();
  const products = checked.flatMap((row) => (row.product ? [row.product] : []));
  // One all-or-nothing write. If a row fails the repository's own checks (for example, a CAS taken
  // after the check above), nothing is saved and the ZodError comes back as a 422 naming the row.
  const saved = await repo.createProducts(products, actor);
  return created({ created: saved.length });
});
