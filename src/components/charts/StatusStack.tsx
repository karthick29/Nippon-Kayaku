'use client';

import Link from 'next/link';
import { Archive, FlaskConical, FlaskRound, Rocket, type LucideIcon } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { stackSegments, statusColor } from './chart-theme';
import type { ChartDatum } from './ChartCard';

/* ════════════════════════════════════════════════════════════════════
   Composition of a whole: a single 100% stacked bar.

   Chosen over a donut deliberately. A donut puts every slice adjacent to
   every other (the "all pairs" case), where only three palette slots
   clear the CVD floors. A stacked bar only ever places neighbours side
   by side, and it reads shares more accurately than angle does.

   Colour follows the status name (statusColor), so a status keeps its hue
   when another status is empty. Zero rows stay in the legend with 0 and
   draw no segment. Each legend row has an icon and a text label, so status
   never depends on colour alone, and it links to the filtered list when
   the row has an href.
   ════════════════════════════════════════════════════════════════════ */

/** Lucide icon per product status. Unknown names have no icon and keep their text. */
const STATUS_ICON: Record<string, LucideIcon> = {
  Commercial: Rocket,
  Development: FlaskConical,
  Pilot: FlaskRound,
  Discontinued: Archive,
};

export function StatusStack({ data }: { data: ChartDatum[] }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div>
      <div className="astra-stack" aria-hidden="true">
        {stackSegments(data).map((seg) => (
          <div key={seg.key} className="astra-stack__seg" style={{ flexGrow: seg.value, background: seg.color }} />
        ))}
      </div>

      <ul className="astra-stack__legend">
        {data.map((d) => {
          const colour = d.color ?? statusColor(d.key);
          const Icon = STATUS_ICON[d.key];
          const content = (
            <>
              <span className="astra-legend__swatch" style={{ background: colour }} aria-hidden="true" />
              {Icon && <Icon size={14} className="astra-stack__icon" aria-hidden="true" />}
              <span className="astra-stack__legend-label">{d.label}</span>
              <span className="astra-stack__legend-value">
                {formatNumber(d.value)}
                <span className="astra-stack__legend-pct">{total ? Math.round((d.value / total) * 100) : 0}%</span>
              </span>
            </>
          );

          return (
            <li className="astra-stack__legend-item" key={d.key}>
              {d.href ? (
                <Link href={d.href} className="astra-stack__legend-link">
                  {content}
                </Link>
              ) : (
                <div className="astra-stack__legend-link">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
