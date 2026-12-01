'use client';

import Link from 'next/link';
import { cx } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import type { ChartDatum } from './ChartCard';

/* ════════════════════════════════════════════════════════════════════
   Horizontal magnitude bars.

   Form choice: the job is "compare magnitudes across named categories",
   so this is a ranked horizontal bar, not a donut. Identity comes from
   the row label, so the encoding is single-hue and no categorical palette
   slot is consumed. Every bar carries a direct value label.

   Each row is a list item. A row with an href is one link around the label,
   the value and the bar, so the whole row is the target (44px on coarse
   pointers, see astra-dash). A zero value draws no bar.
   ════════════════════════════════════════════════════════════════════ */

export interface MagnitudeBarsProps {
  data: ChartDatum[];
  /** Maximum rows to render; the rest are summarised in the footer. */
  limit?: number;
  /** Suffix after the value, e.g. "companies". */
  unit?: string;
  className?: string;
}

/** Smallest drawn width for a non-zero value, so a small count stays visible. */
const MIN_VISIBLE_PERCENT = 1.5;

export function MagnitudeBars({ data, limit = 10, unit, className }: MagnitudeBarsProps) {
  const rows = data.slice(0, limit);
  const hidden = data.length - rows.length;
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className={cx('astra-bars', className)}>
      <ol className="astra-bars__list">
        {rows.map((d) => {
          const width = d.value > 0 ? Math.max((d.value / max) * 100, MIN_VISIBLE_PERCENT) : 0;
          const content = (
            <>
              <div className="astra-bars__head">
                <span className="astra-bars__label" title={d.label}>
                  {d.label}
                </span>
                <span className="astra-bars__value">
                  {formatNumber(d.value)}
                  {unit && <span className="astra-bars__unit"> {unit}</span>}
                </span>
              </div>
              <div className="astra-bars__track">
                <div
                  className="astra-bars__fill"
                  style={{ width: `${width}%`, background: d.color ?? 'var(--vbds-chart-1)' }}
                />
              </div>
            </>
          );

          return (
            <li className="astra-bars__row" key={d.key}>
              {d.href ? (
                <Link href={d.href} className="astra-bars__link">
                  {content}
                </Link>
              ) : (
                <div className="astra-bars__body">{content}</div>
              )}
            </li>
          );
        })}
      </ol>

      {hidden > 0 && (
        <p className="astra-bars__more">
          + {hidden} more {hidden === 1 ? 'row' : 'rows'}. Open the data table for the full list.
        </p>
      )}
    </div>
  );
}
