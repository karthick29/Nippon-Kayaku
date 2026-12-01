import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECENT_DAYS, TREND_MONTHS, trendWindow } from '../src/server/repo/window';
import { SEED_NOW } from '../src/data/dataset';
import { compareValues, pageWindow } from '../src/server/repo/lists';

/* The reference window (D12) and the shared list helpers. No adapter is needed. */

test('with no products, the window ends at SEED_NOW and the last month is partial', () => {
  const window = trendWindow(undefined);
  assert.equal(window.end, SEED_NOW.toISOString());
  assert.equal(window.months.length, TREND_MONTHS);
  assert.equal(window.months.at(-1)!.key, '2026-07');
  assert.equal(window.months.at(-1)!.label, 'Jul (so far)');
  assert.equal(window.months[0]!.key, '2025-08');
  assert.equal(window.since, new Date(SEED_NOW.getTime() - RECENT_DAYS * 86_400_000).toISOString());
});

test('a newest product at the very end of its month leaves that month unlabelled', () => {
  const window = trendWindow('2026-05-31T23:59:59.999Z');
  assert.equal(window.months.at(-1)!.key, '2026-05');
  assert.equal(window.months.at(-1)!.label, 'May');
  assert.equal(window.months.at(-2)!.label, 'Apr');
});

test('a partial newest month is labelled "so far" and the months run oldest first', () => {
  const window = trendWindow('2026-06-11T10:15:00.000Z');
  assert.equal(window.months.at(-1)!.label, 'Jun (so far)');
  const keys = window.months.map((m) => m.key);
  assert.deepEqual(keys, [...keys].sort());
  assert.equal(window.since, '2026-05-12T10:15:00.000Z');
});

test('pageWindow keeps the page and size within bounds and never clamps the page down', () => {
  assert.deepEqual(pageWindow(0, 1000), { page: 1, pageSize: 200, skip: 0 });
  assert.deepEqual(pageWindow(3, 100), { page: 3, pageSize: 100, skip: 200 });
  assert.deepEqual(pageWindow(99, 100), { page: 99, pageSize: 100, skip: 9800 });
  assert.equal(pageWindow(2, 0).pageSize, 1);
});

test('compareValues orders numbers as numbers and text with numeric runs', () => {
  assert.ok(compareValues(2, 10) < 0);
  assert.ok(compareValues('Sodium 2', 'Sodium 10') < 0);
  assert.equal(compareValues(undefined, ''), 0);
});
