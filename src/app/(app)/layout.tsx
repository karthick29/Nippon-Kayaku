import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { auth } from '@/server/auth';
import { repo } from '@/server/repo';

export const dynamic = 'force-dynamic';

/** Audit rows read for the bell. The 24-hour count only sees these rows, so it is capped here. */
const ACTIVITY_LIMIT = 20;
const DAY_MS = 86_400_000;

/**
 * Authenticated shell. Every route inside the (app) group is guarded
 * here as well as by middleware — middleware alone can be bypassed if a
 * route is ever rendered outside the matcher.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session) redirect('/sign-in');

  const [counts, recentActivity] = await Promise.all([repo.catalogueCounts(), repo.listAuditLogs(ACTIVITY_LIMIT)]);

  const since = Date.now() - DAY_MS;
  const changed = recentActivity.filter((a) => new Date(a.createdAt).getTime() > since).length;

  return (
    <AppShell
      user={session.user}
      counts={counts}
      recentChanges={{ count: changed, capped: changed === ACTIVITY_LIMIT }}
    >
      {children}
    </AppShell>
  );
}
