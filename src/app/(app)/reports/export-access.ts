import type { Role } from '@/lib/types';
import { can } from '@/server/rbac';

/** Shown beside the export buttons when the signed-in role cannot export (decision D3). */
export const EXPORT_NEEDS_ROLE = 'Exporting needs the Analyst role or above';

export interface ExportAccess {
  allowed: boolean;
  /** The visible reason when `allowed` is false; null when exports are available. */
  reason: string | null;
}

/**
 * Whether a role may export reports. Computed on the server and passed to the
 * builder as plain data; exports are generated in the browser, so this gate
 * is what keeps Viewers from producing files.
 */
export function exportAccess(role: Role | undefined): ExportAccess {
  return can(role, 'report:export') ? { allowed: true, reason: null } : { allowed: false, reason: EXPORT_NEEDS_ROLE };
}
