'use client';

import { BarChart3, Table2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Card, IconButton, Tooltip } from '@/components/vbds';
import { cx } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

/* ════════════════════════════════════════════════════════════════════
   Chart container.

   Every chart ships a table view. That is not a nicety: three light-mode
   palette slots fall below 3:1 contrast against the surface, and the
   dataviz relief rule requires visible labels or a table for those.

   The table is always in the DOM. It is shown when the toggle is on and
   is visually hidden otherwise, so screen-reader users always get every
   value, including each series of a multi-series chart. The chart itself
   is the visual view; its toggle reports its state with aria-pressed.
   ════════════════════════════════════════════════════════════════════ */

export interface ChartDatum {
  key: string;
  label: string;
  /** Total for the row. Drives the share column and whether the card has data. */
  value: number;
  color?: string;
  /**
   * Optional drill-down target. A plain string rather than a callback,
   * because chart data crosses the Server→Client component boundary and
   * functions are not serializable across it.
   */
  href?: string;
  /** One value per series, for multi-series charts (see ChartCardProps.series). */
  values?: Record<string, number>;
}

/** A column of a multi-series table. `key` indexes ChartDatum.values. */
export interface ChartSeries {
  key: string;
  label: string;
}

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  /** A one-line text summary shown under the header, for the chart's figure. */
  summary?: string;
  /** Column heading for the value column in the table view. */
  valueLabel?: string;
  data: ChartDatum[];
  /** When set, the table has one column per series instead of value and share. */
  series?: ChartSeries[];
  action?: ReactNode;
  children: ReactNode;
  /** Rendered instead of the chart when there is no data. */
  empty?: ReactNode;
  className?: string;
}

export function ChartCard({
  title,
  subtitle,
  summary,
  valueLabel = 'Count',
  data,
  series,
  action,
  children,
  empty,
  className,
}: ChartCardProps) {
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const hasData = data.length > 0 && total > 0;

  return (
    <figure className={cx('astra-chart', className)} aria-labelledby={titleId}>
      <Card padding="md">
        <div className="vbds-card__header">
          <div style={{ minWidth: 0 }}>
            <h3 className="vbds-card__title" id={titleId}>
              {title}
            </h3>
            {subtitle && <p className="vbds-card__subtitle">{subtitle}</p>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--vbds-space-4)' }}>
            {action}
            {hasData && (
              <Tooltip content={showTable ? 'Show chart' : 'Show data table'}>
                <IconButton
                  size="sm"
                  icon={showTable ? <BarChart3 size={14} /> : <Table2 size={14} />}
                  label="Show data table"
                  aria-pressed={showTable}
                  onClick={() => setShowTable((v) => !v)}
                />
              </Tooltip>
            )}
          </div>
        </div>

        {!hasData ? (
          (empty ?? <p className="astra-chart-empty">No data yet</p>)
        ) : (
          <>
            {summary && <p className="astra-chart-summary">{summary}</p>}
            {!showTable && children}
            <div className={showTable ? 'astra-scroll-x' : 'astra-sr-only'}>
              <table className="astra-table" style={{ fontSize: 'var(--vbds-caption-size)' }}>
                <caption className="astra-sr-only">
                  {title} — {subtitle ?? 'data table'}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{title}</th>
                    {series ? (
                      series.map((s) => (
                        <th key={s.key} scope="col" style={{ textAlign: 'right' }}>
                          {s.label}
                        </th>
                      ))
                    ) : (
                      <>
                        <th scope="col" style={{ textAlign: 'right' }}>
                          {valueLabel}
                        </th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                          Share
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.key}>
                      <th scope="row" style={{ fontWeight: 500, textAlign: 'left', whiteSpace: 'normal' }}>
                        {d.label}
                      </th>
                      {series ? (
                        series.map((s) => (
                          <td key={s.key} className="astra-table__num">
                            {formatNumber(d.values?.[s.key] ?? 0)}
                          </td>
                        ))
                      ) : (
                        <>
                          <td className="astra-table__num">{formatNumber(d.value)}</td>
                          <td className="astra-table__num" style={{ color: 'var(--vbds-text-secondary)' }}>
                            {total ? `${Math.round((d.value / total) * 100)}%` : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </figure>
  );
}
