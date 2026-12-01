import Link from 'next/link';
import { Activity } from 'lucide-react';
import { EmptyState } from '@/components/vbds';
import { activityHref, type SlugIndex } from '@/lib/dashboard-view';
import { formatRelative } from '@/lib/format';
import type { AuditLog } from '@/lib/types';

/* ════════════════════════════════════════════════════════════════════
   Recent changes. The page renders this only for callers with audit:read,
   so the rows never reach the page for anyone else.

   A row links to its product or company while that record is live.
   Deletions and rows whose record has gone are plain text.
   ════════════════════════════════════════════════════════════════════ */

function toneFor(action: AuditLog['action']): 'create' | 'update' | 'delete' {
  if (action === 'CREATE') return 'create';
  if (action === 'DELETE') return 'delete';
  return 'update';
}

export function ActivityList({ entries, slugs }: { entries: AuditLog[]; slugs: SlugIndex }) {
  if (entries.length === 0) {
    return <EmptyState size="sm" title="No changes recorded yet" />;
  }

  return (
    <ol className="astra-timeline astra-dash-activity">
      {entries.map((entry) => {
        const href = activityHref(entry, slugs);
        return (
          <li className="astra-timeline__item" key={entry.id}>
            <span className={`astra-timeline__dot astra-timeline__dot--${toneFor(entry.action)}`} aria-hidden="true">
              <Activity size={13} />
            </span>
            <div className="astra-timeline__main">
              <div className="astra-timeline__title">
                {href ? (
                  <Link href={href} className="astra-dash-activity__link">
                    {entry.summary}
                  </Link>
                ) : (
                  entry.summary
                )}
              </div>
              <div className="astra-timeline__meta">
                {entry.actorName} · {formatRelative(entry.createdAt)}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
