import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, readJson, route } from '@/server/api';
import { currentActor, requirePermission } from '@/server/auth';
import { repo } from '@/server/repo';

export const dynamic = 'force-dynamic';

const exportSchema = z.object({
  report: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(120),
  format: z.enum(['csv', 'xlsx', 'pdf']),
  rows: z.number().int().min(0).max(1_000_000),
});

/**
 * POST /api/audit/exports — records a report export in the audit log. The browser calls it before it
 * makes the file, so an export that cannot be recorded is not made at all.
 */
export const POST = route(async (request: NextRequest) => {
  await requirePermission('report:export');
  const body = exportSchema.parse(await readJson(request));
  const actor = await currentActor();

  const entry = await repo.recordAudit({
    action: 'EXPORT',
    entity: 'report',
    entityId: body.report,
    entityLabel: body.title,
    actorId: actor.id,
    actorName: actor.name,
    summary: `Exported ${body.rows} ${body.rows === 1 ? 'row' : 'rows'} of ${body.title} as ${body.format.toUpperCase()}`,
  });
  return ok({ id: entry.id });
});
