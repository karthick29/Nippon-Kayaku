import { NextResponse, type NextRequest } from 'next/server';
import { fail, ok, route } from '@/server/api';
import { requirePermission } from '@/server/auth';
import { MAX_STRUCTURE_LENGTH, molfileFor, queryMolfileFor } from '@/server/chem/rdkit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/structure/molfile?smiles=
 * A 2D molfile for loading a structure into the editor. Loading a molfile
 * rather than a SMILES string keeps stereochemistry and unspecified double
 * bonds exactly as stored — see `molfileFor`. Same 422 envelope as /depict.
 *
 * GET /api/structure/molfile?smarts=
 * A 2D query molfile for a SMARTS pattern (a plain SMILES reads too), as
 * text/plain, so the editor reopens it as a query — see `queryMolfileFor`.
 * A `smarts` parameter takes precedence over `smiles`.
 */
export const GET = route(async (request: NextRequest) => {
  await requirePermission('product:read');

  const params = request.nextUrl.searchParams;
  const smarts = params.get('smarts');
  if (smarts !== null) {
    const pattern = smarts.trim();
    if (!pattern || pattern.length > MAX_STRUCTURE_LENGTH) {
      return fail('Validation failed', 422, { fields: { smarts: `Enter a SMARTS pattern up to ${MAX_STRUCTURE_LENGTH} characters` } });
    }
    const query = await queryMolfileFor(pattern);
    if (!query) return fail('Validation failed', 422, { fields: { smarts: 'Not a valid SMARTS pattern' } });
    return new NextResponse(query, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const smiles = (params.get('smiles') ?? '').trim();
  if (!smiles || smiles.length > MAX_STRUCTURE_LENGTH) {
    return fail('Validation failed', 422, { fields: { smiles: `Enter a SMILES string up to ${MAX_STRUCTURE_LENGTH} characters` } });
  }
  const molfile = await molfileFor(smiles);
  if (!molfile) return fail('Validation failed', 422, { fields: { smiles: 'Not a valid structure' } });
  return ok({ molfile });
});
