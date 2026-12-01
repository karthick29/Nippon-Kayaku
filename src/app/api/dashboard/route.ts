import { ok, route } from '@/server/api';
import { requirePermission } from '@/server/auth';
import { can } from '@/server/rbac';
import { repo } from '@/server/repo';

export const dynamic = 'force-dynamic';

/**
 * GET /api/dashboard — every metric and chart series for the dashboard.
 * Recent activity is audit data: it is returned only to callers with audit:read,
 * and the field-level `changes` diff is never part of this payload.
 */
export const GET = route(async () => {
  const session = await requirePermission('product:read');
  const metrics = await repo.dashboard();
  const recentActivity = can(session.user.role, 'audit:read')
    ? metrics.recentActivity.map((entry) => ({ ...entry, changes: undefined }))
    : [];
  return ok({ ...metrics, recentActivity });
});
