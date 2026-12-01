import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { created, fail, readJson, route } from '@/server/api';
import { currentActor, requirePermission } from '@/server/auth';
import { repo } from '@/server/repo';
import { casSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const duplicateSchema = z.object({ casNumber: casSchema });

type Context = { params: Promise<{ id: string }> };

/**
 * POST /api/products/:id/duplicate — a copy of the product and its supplier links, under a CAS
 * number the caller supplies. A copy never takes the source's CAS: a CAS number belongs to one
 * active product (decision D9), so the copy's number is checked by the create like any other.
 */
export const POST = route(async (request: NextRequest, { params }: Context) => {
  await requirePermission('product:create');
  const { id } = await params;
  const { casNumber } = duplicateSchema.parse(await readJson(request));

  const source = await repo.getProduct(id);
  if (!source) return fail('Product not found', 404);
  const links = await repo.getProductCompanies(source.id);
  const actor = await currentActor();

  const copy = await repo.createProduct(
    {
      name: `${source.name} (copy)`,
      casNumber,
      smiles: source.smiles,
      inchiKey: source.inchiKey,
      molecularFormula: source.molecularFormula,
      molecularWeight: source.molecularWeight,
      applicationId: source.applicationId,
      categoryId: source.categoryId,
      status: 'Development',
      description: source.description,
      synonyms: source.synonyms,
      companies: links.map((link) => ({
        companyId: link.company.id,
        productCodes: link.productCodes,
        strength: link.strength,
        presentation: link.presentation,
        remarks: link.remarks,
      })),
    },
    actor,
  );

  return created(copy);
});
