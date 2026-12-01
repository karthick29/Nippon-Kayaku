import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SERIES, stackSegments } from '../src/components/charts/chart-theme';
import { statusRows } from '../src/lib/dashboard-view';

/*
 * What the status stack draws, as data: the segments and their colours. The
 * component renders exactly these (StatusStack calls stackSegments), so this
 * is the snapshot without rendering JSX.
 */

const bucketsFor = (counts: Record<string, number>) =>
  Object.entries(counts).map(([key, value]) => ({ key, label: key, value, colorKey: undefined }));

describe('status stack segments', () => {
  it('keeps Commercial on its slot when Development has no products', () => {
    const segments = stackSegments(statusRows(bucketsFor({ Commercial: 4, Pilot: 2 })));
    assert.deepEqual(
      segments.map((s) => [s.key, s.color]),
      [
        ['Commercial', SERIES[0]],
        ['Pilot', SERIES[2]],
      ],
    );
  });

  it('keeps Commercial on the same slot when Development gains products', () => {
    const before = stackSegments(statusRows(bucketsFor({ Commercial: 4, Pilot: 2 })));
    const after = stackSegments(statusRows(bucketsFor({ Commercial: 4, Development: 1, Pilot: 2 })));
    assert.equal(before.find((s) => s.key === 'Commercial')!.color, after.find((s) => s.key === 'Commercial')!.color);
    assert.equal(after.find((s) => s.key === 'Development')!.color, SERIES[1]);
  });

  it('draws nothing for a zero status, though the legend still lists it', () => {
    const rows = statusRows(bucketsFor({ Commercial: 4 }));
    assert.equal(rows.length, 4);
    assert.deepEqual(
      stackSegments(rows).map((s) => s.key),
      ['Commercial'],
    );
  });

  it('keeps a row colour the caller supplies', () => {
    const [segment] = stackSegments([{ key: 'Pilot', value: 3, color: 'var(--vbds-chart-8)' }]);
    assert.equal(segment!.color, 'var(--vbds-chart-8)');
  });
});
