import type { NextRequest } from 'next/server';
import { ok, route } from '@/server/api';
import { requirePermission } from '@/server/auth';
import { throwFieldError } from '@/server/field-error';
import { repo } from '@/server/repo';

export const dynamic = 'force-dynamic';

/**
 * Reads an integer query parameter. Absent or empty uses the default, a value
 * that is not a whole number is a 422, and a whole number outside the range is
 * clamped to it.
 */
function integerParam(params: URLSearchParams, name: string, fallback: number, min: number, max: number): number {
  const raw = params.get(name)?.trim();
  if (!raw) return fallback;
  if (!/^[+-]?\d+$/.test(raw)) throwFieldError([name], `${name} must be a whole number`);
  return Math.min(max, Math.max(min, Number.parseInt(raw, 10)));
}

/**
 * GET /api/audit — audit trail, newest first. `entityId` scopes either form to one record.
 *   page (default 1) and pageSize (default 50, max 200): one page as
 *     { rows, total, page, pageSize, pageCount }.
 *   limit (default 100, max 500): the newest `limit` entries as a plain array.
 */
export const GET = route(async (request: NextRequest) => {
  await requirePermission('audit:read');

  const params = request.nextUrl.searchParams;
  const entityId = params.get('entityId') || undefined;

  if (params.has('page') || params.has('pageSize')) {
    const page = integerParam(params, 'page', 1, 1, 1_000_000);
    const pageSize = integerParam(params, 'pageSize', 50, 1, 200);
    return ok(await repo.pageAuditLogs({ page, pageSize, entityId }));
  }

  const limit = integerParam(params, 'limit', 100, 1, 500);
  const logs = entityId ? await repo.listEntityAuditLogs(entityId, limit) : await repo.listAuditLogs(limit);
  return ok(logs);
});
