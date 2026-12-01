import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/vbds';
import { History } from 'lucide-react';
import { formatDateTime, formatRelative } from '@/lib/format';
import { auth } from '@/server/auth';
import { can } from '@/server/rbac';
import { repo } from '@/server/repo';
import type { AuditAction, AuditLog } from '@/lib/types';

export const metadata: Metadata = { title: 'Audit Logs · Settings' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;
const MAX_PAGE = 1_000_000;

const ACTION_TONE: Record<AuditAction, 'success' | 'info' | 'danger' | 'warning' | 'neutral'> = {
  CREATE: 'success',
  UPDATE: 'info',
  DELETE: 'danger',
  RESTORE: 'warning',
  EXPORT: 'neutral',
  LOGIN: 'neutral',
};

type SearchParams = Promise<{ page?: string }>;

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await auth();
  if (!can(session?.user.role, 'audit:read')) {
    redirect('/settings');
  }

  const { page: pageParam } = await searchParams;
  const requested = Number.parseInt(pageParam ?? '1', 10);
  const page = Number.isFinite(requested) ? Math.min(MAX_PAGE, Math.max(1, requested)) : 1;

  const { rows: logs, total, pageCount } = await repo.pageAuditLogs({ page, pageSize: PAGE_SIZE });

  // A page past the end (an old link, say) has no rows: send the reader to the last page.
  if (total > 0 && logs.length === 0) redirect(pageHref(pageCount));

  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, page * PAGE_SIZE);

  return (
    <Card padding="none">
      <div style={{ padding: 'var(--vbds-space-20) var(--vbds-space-20) 0' }}>
        <CardHeader
          title="Audit log"
          subtitle="Append-only record of every data change, with a field-level diff. Entries are never edited or deleted."
        />
      </div>

      {total === 0 ? (
        <EmptyState icon={<History size={22} />} title="No activity recorded yet" />
      ) : (
        <>
          <div className="astra-table-scroll">
            <table className="astra-table astra-table--wrap">
              <thead>
                <tr>
                  <th style={{ width: 100 }}>Action</th>
                  <th style={{ width: 100 }}>Entity</th>
                  <th>Summary</th>
                  <th style={{ width: 260 }}>Changes</th>
                  <th style={{ width: 150 }}>Actor</th>
                  <th style={{ width: 190 }}>When</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <Badge tone={ACTION_TONE[log.action]} size="sm" dot>
                        {log.action}
                      </Badge>
                    </td>
                    <td>{log.entity}</td>
                    <td>{log.summary}</td>
                    <td>
                      <Changes changes={log.changes} />
                    </td>
                    <td>{log.actorName}</td>
                    <td title={formatDateTime(log.createdAt)}>
                      {formatRelative(log.createdAt)}
                      <span style={{ color: 'var(--vbds-text-tertiary)', marginLeft: 6 }}>
                        {formatDateTime(log.createdAt)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="astra-table-footer">
            <span>
              Showing <strong>{from}</strong>–<strong>{to}</strong> of <strong>{total}</strong> entries
            </span>

            <nav aria-label="Audit log pages" className="astra-pagination">
              <span style={{ color: 'var(--vbds-text-secondary)', marginRight: 'var(--vbds-space-8)' }}>
                Page {page} of {pageCount}
              </span>
              {page > 1 ? (
                <Button variant="outlined" size="sm" href={pageHref(page - 1)}>
                  Newer
                </Button>
              ) : (
                <Button variant="outlined" size="sm" disabled>
                  Newer
                </Button>
              )}
              {page < pageCount ? (
                <Button variant="outlined" size="sm" href={pageHref(page + 1)}>
                  Older
                </Button>
              ) : (
                <Button variant="outlined" size="sm" disabled>
                  Older
                </Button>
              )}
            </nav>
          </div>
        </>
      )}
    </Card>
  );
}

function pageHref(page: number): string {
  return `/settings/audit?page=${page}`;
}

/**
 * The field-level diff. One change is shown as text; several are behind a
 * disclosure, so every from → to pair is reachable by keyboard and screen
 * reader, with no hover-only text and no silently dropped fields.
 */
function Changes({ changes }: { changes?: AuditLog['changes'] }) {
  const entries = Object.entries(changes ?? {});
  if (entries.length === 0) return <>—</>;

  const lines = entries.map(([field, change]) => (
    <span key={field} style={{ display: 'block' }}>
      <strong style={{ fontWeight: 600 }}>{field}</strong>: {formatValue(change.from)} → {formatValue(change.to)}
    </span>
  ));

  if (entries.length === 1) return lines;

  return (
    <details>
      <summary style={{ cursor: 'pointer' }}>{entries.length} fields changed</summary>
      <div style={{ marginTop: 4 }}>{lines}</div>
    </details>
  );
}

/** One audit value as text. Objects are JSON; empty values are shown explicitly. */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value === '' ? '""' : value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
