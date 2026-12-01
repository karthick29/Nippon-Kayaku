import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page/PageHeader';
import { auth } from '@/server/auth';
import { can } from '@/server/rbac';
import { GROUPS } from './groups';
import { GroupSkeleton } from './WorkspaceGroup';
import { SectionBoundary } from './SectionBoundary';
import { WorkspaceRail } from './WorkspaceRail';
import { WhatWeHave } from './WhatWeHave';
import { WhoMakesIt } from './WhoMakesIt';
import { WhatChanged } from './WhatChanged';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

/*
 * Each group is its own Suspense and error boundary, so the page streams in
 * pieces and one failing group does not blank the others. There is
 * deliberately no route-level loading.tsx: it would commit a 200 before a
 * missing product could 404.
 */
export default async function DashboardPage() {
  const session = await auth();
  const firstName = session?.user.name.split(' ')[0] ?? 'there';
  const canCreate = can(session?.user.role, 'product:create');
  const canAudit = can(session?.user.role, 'audit:read');

  return (
    <div className="astra-page astra-dash">
      <PageHeader
        title={`Good to see you, ${firstName}`}
        subtitle="Portfolio coverage across products, suppliers and manufacturing capability."
      />

      <div className="astra-dash-layout">
        <WorkspaceRail canCreate={canCreate} />

        <div className="astra-dash-main">
          <SectionBoundary title={GROUPS.have.title}>
            <Suspense
              fallback={
                <GroupSkeleton title={GROUPS.have.title} subtitle={GROUPS.have.subtitle} kpis={4} cards={2} />
              }
            >
              <WhatWeHave canCreate={canCreate} />
            </Suspense>
          </SectionBoundary>

          <SectionBoundary title={GROUPS.who.title}>
            <Suspense
              fallback={<GroupSkeleton title={GROUPS.who.title} subtitle={GROUPS.who.subtitle} kpis={4} cards={4} />}
            >
              <WhoMakesIt />
            </Suspense>
          </SectionBoundary>

          <SectionBoundary title={GROUPS.changed.title}>
            <Suspense
              fallback={
                <GroupSkeleton
                  title={GROUPS.changed.title}
                  subtitle={GROUPS.changed.subtitle}
                  kpis={4}
                  cards={0}
                  wideCards={canAudit ? 2 : 1}
                />
              }
            >
              <WhatChanged canAudit={canAudit} />
            </Suspense>
          </SectionBoundary>
        </div>
      </div>
    </div>
  );
}
