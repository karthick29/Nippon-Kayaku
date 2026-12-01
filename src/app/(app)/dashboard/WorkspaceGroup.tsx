import type { ReactNode } from 'react';
import { Skeleton } from '@/components/vbds';

/* ════════════════════════════════════════════════════════════════════
   One question group on the dashboard: a labelled section with its own
   heading. The heading is an h2; the cards inside it use h3.
   ════════════════════════════════════════════════════════════════════ */

export function WorkspaceGroup({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="astra-dash-group">
      <div className="astra-dash-group__head">
        <h2 id={headingId} className="astra-dash-question">
          {title}
        </h2>
        <p className="astra-dash-question__sub">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

/**
 * Loading state for a group. It has the group's heading and the same KPI
 * row and card rows as the loaded group, so the page does not jump when the
 * data arrives.
 */
export function GroupSkeleton({
  title,
  subtitle,
  kpis = 4,
  cards = 2,
  wideCards = 0,
}: {
  title: string;
  subtitle: string;
  kpis?: number;
  cards?: number;
  wideCards?: number;
}) {
  return (
    <section className="astra-dash-group" aria-label={title} aria-busy="true">
      <div className="astra-dash-group__head">
        <h2 className="astra-dash-question">{title}</h2>
        <p className="astra-dash-question__sub">{subtitle}</p>
      </div>
      <div className="astra-dash-kpis" aria-hidden="true">
        {Array.from({ length: kpis }).map((_, i) => (
          <div key={i} className="astra-dash-kpi astra-dash-skeleton astra-dash-skeleton--kpi">
            <Skeleton variant="text" width="50%" />
            <Skeleton width="40%" height={24} />
          </div>
        ))}
      </div>
      <div className="astra-dash-cards" aria-hidden="true">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="astra-dash-skeleton astra-dash-skeleton--card" />
        ))}
        {Array.from({ length: wideCards }).map((_, i) => (
          <div key={`wide-${i}`} className="astra-dash-skeleton astra-dash-skeleton--card astra-dash-card--wide" />
        ))}
      </div>
    </section>
  );
}
