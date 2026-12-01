import type { NextRequest } from 'next/server';
import { fail, ok, route } from '@/server/api';
import { requirePermission } from '@/server/auth';
import { depictStructureCached, describeStructure, MAX_STRUCTURE_LENGTH, refusalFor } from '@/server/chem/rdkit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/structure/depict?smiles=&w=&h=
 * Canonicalises a SMILES string and returns its depiction, formula and
 * identity. Backs the live structure preview in the product forms.
 * Unparseable input is a 422 on the `smiles` field, same envelope as Zod.
 */
export const GET = route(async (request: NextRequest) => {
  await requirePermission('product:read');

  const params = request.nextUrl.searchParams;
  const smiles = (params.get('smiles') ?? '').trim();
  if (!smiles || smiles.length > MAX_STRUCTURE_LENGTH) {
    return fail('Validation failed', 422, { fields: { smiles: `Enter a SMILES string up to ${MAX_STRUCTURE_LENGTH} characters` } });
  }

  const clamp = (v: string | null, fallback: number) => Math.min(600, Math.max(80, Number(v) || fallback));
  const [info, depiction] = await Promise.all([
    describeStructure(smiles),
    depictStructureCached(smiles, { width: clamp(params.get('w'), 240), height: clamp(params.get('h'), 180) }),
  ]);
  const svg = depiction.svg;

  if (!info || !svg) {
    return fail('Validation failed', 422, { fields: { smiles: info ? 'Not a valid structure' : await refusalFor(smiles) } });
  }
  const response = ok({ ...info, svg });
  // Server-Timing reports whether the drawing was reused, so a repeat request can be seen in the browser.
  response.headers.set('Server-Timing', `depict;desc="${depiction.cached ? 'cache' : 'drawn'}"`);
  return response;
});
