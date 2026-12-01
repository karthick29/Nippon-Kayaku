import Link from 'next/link';
import { cx } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

/* ════════════════════════════════════════════════════════════════════
   One KPI on the dashboard. The whole tile is a link to the list it
   counts. The accessible name reads label, value, caption, then where it
   goes, so a screen-reader user hears the target without a tooltip.
   ════════════════════════════════════════════════════════════════════ */

export function KpiTile({
  label,
  value,
  caption,
  href,
  target,
  focal = false,
}: {
  label: string;
  value: number | string;
  caption?: string;
  href: string;
  /** Where the link goes, in words. Read aloud after the caption. */
  target: string;
  /** The page's main figure: drawn at display size. */
  focal?: boolean;
}) {
  return (
    <Link href={href} className={cx('astra-dash-kpi', focal && 'astra-dash-kpi--focal')}>
      <span className="astra-dash-kpi__label">{label}</span>
      <span className="astra-dash-kpi__value">{typeof value === 'number' ? formatNumber(value) : value}</span>
      {caption && <span className="astra-dash-kpi__caption">{caption}</span>}
      <span className="astra-sr-only">. Opens {target}.</span>
    </Link>
  );
}
