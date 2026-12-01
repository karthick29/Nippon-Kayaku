import type { NextRequest } from 'next/server';
import { ok, readJson, route } from '@/server/api';
import { currentActor, requirePermission } from '@/server/auth';
import { repo } from '@/server/repo';
import { bulkEditSchema, bulkIdsSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/** POST /api/products/bulk — bulk edit selected products, all or nothing (one repository write). */
export const POST = route(async (request: NextRequest) => {
  await requirePermission('product:update');
  const { ids, patch } = bulkEditSchema.parse(await readJson(request));
  const actor = await currentActor();

  const { changed } = await repo.updateProducts(ids, patch, actor);
  return ok({ updated: changed });
});

/** DELETE /api/products/bulk — soft-delete selected products. */
export const DELETE = route(async (request: NextRequest) => {
  await requirePermission('product:delete');
  const { ids } = bulkIdsSchema.parse(await readJson(request));
  const actor = await currentActor();
  const deleted = await repo.deleteProducts(ids, actor);
  return ok({ deleted });
});
