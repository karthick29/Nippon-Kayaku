'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { formatNumber } from '@/lib/format';
import { AXIS, GRID, SERIES, axisTick } from './chart-theme';

/* ════════════════════════════════════════════════════════════════════
   Change over time: a line chart with one shared y-axis.

   Two series (products, companies) counted in the same unit, so a single
   axis is correct. Never a second y-scale: a dual axis makes any two
   series look correlated by construction.

   Marks: solid horizontal grid, 2px strokes, value labels on each series'
   peak and on the final point. Animation is off: a chart that draws itself
   on entry is motion the page does not need. The SVG is hidden from
   assistive technology; the legend (text) and the table (ChartCard) carry
   the series names and values.
   ════════════════════════════════════════════════════════════════════ */

export interface TrendPoint {
  month: string;
  products: number;
  companies: number;
}

type SeriesKey = 'products' | 'companies';

function TrendTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="astra-chart-tooltip">
      <div className="astra-chart-tooltip__label">{label}</div>
      {payload.map((entry) => (
        <div className="astra-chart-tooltip__row" key={entry.dataKey as string}>
          <span className="astra-chart-tooltip__swatch" style={{ background: entry.color }} />
          {entry.name}
          <span className="astra-chart-tooltip__value">{formatNumber(Number(entry.value ?? 0))}</span>
        </div>
      ))}
    </div>
  );
}

/** Index of a series' largest value. A tie goes to the later month. -1 when the series never rises above zero. */
function peakIndex(data: TrendPoint[], key: SeriesKey): number {
  let best = 0;
  let index = -1;
  data.forEach((point, i) => {
    if (point[key] > 0 && point[key] >= best) {
      best = point[key];
      index = i;
    }
  });
  return index;
}

interface LabelProps {
  x?: number | string;
  y?: number | string;
  value?: number | string;
  index?: number;
}

/** A Recharts label that draws the value at the given points only. `dy` keeps the two series' labels apart. */
function pointLabel(points: Set<number>, dy: number) {
  return function PointLabel({ x, y, value, index }: LabelProps) {
    const count = Number(value ?? 0);
    // Recharts wants an element back, so an unlabelled point gets an empty group.
    if (index === undefined || !points.has(index) || x === undefined || y === undefined || count <= 0) {
      return <g />;
    }
    return (
      <text
        x={Number(x)}
        y={Number(y) + dy}
        textAnchor="middle"
        style={{ fontSize: 11, fontWeight: 650, fill: 'var(--vbds-text)', fontVariantNumeric: 'tabular-nums' }}
      >
        {formatNumber(count)}
      </text>
    );
  };
}

export function TrendChart({ data, height = 220 }: { data: TrendPoint[]; height?: number }) {
  const last = data.length - 1;
  const productPoints = new Set([last, peakIndex(data, 'products')].filter((i) => i >= 0));
  const companyPoints = new Set([last, peakIndex(data, 'companies')].filter((i) => i >= 0));

  return (
    <div>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: GRID }} dy={4} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
            <Tooltip content={<TrendTooltip />} cursor={{ stroke: AXIS, strokeDasharray: '4 4' }} />
            <Line
              type="monotone"
              dataKey="products"
              name="Products added"
              stroke={SERIES[0]}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              label={pointLabel(productPoints, -8)}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--vbds-surface)' }}
            />
            <Line
              type="monotone"
              dataKey="companies"
              name="Companies added"
              stroke={SERIES[1]}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              label={pointLabel(companyPoints, 16)}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--vbds-surface)' }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* The legend is text, so screen readers hear the series names. */}
      <div className="astra-legend">
        <span className="astra-legend__item">
          <span className="astra-legend__swatch" style={{ background: SERIES[0] }} aria-hidden="true" />
          Products added
        </span>
        <span className="astra-legend__item">
          <span className="astra-legend__swatch" style={{ background: SERIES[1] }} aria-hidden="true" />
          Companies added
        </span>
      </div>
    </div>
  );
}
