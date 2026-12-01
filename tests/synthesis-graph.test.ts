import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSynthesisMap,
  layoutSynthesisMap,
  liveEdges,
  MAP_DEPTH,
  routeEdges,
  traceConsumers,
  type SynthesisMap,
} from '../src/lib/synthesis';
import type { ProductSummary, RouteInputView, SynthesisRouteView, WhereUsedEntry } from '../src/lib/types';

/* Minimal fixtures: only the fields the graph code reads. */

const summary = (id: string, extra: Partial<ProductSummary> = {}): ProductSummary => ({
  id,
  name: id.toUpperCase(),
  slug: id,
  casNumber: '000-00-0',
  status: 'Commercial',
  companyCount: 2,
  deleted: false,
  ...extra,
});

function input(
  routeId: string,
  index: number,
  role: RouteInputView['role'],
  product?: ProductSummary,
  external?: string,
): RouteInputView {
  return {
    id: `${routeId}-in-${index}`,
    routeId,
    role,
    sortOrder: index,
    productId: product?.id,
    externalName: product ? undefined : external,
    product,
  };
}

function route(id: string, productId: string, inputs: RouteInputView[]): SynthesisRouteView {
  return {
    id,
    productId,
    name: `route ${id}`,
    isPreferred: true,
    reviewStatus: 'unreviewed',
    inputs,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

/** A map built the way the server builds one: preferred route per product, MAP_DEPTH-limited. */
function mapFor(
  focusId: string,
  routes: SynthesisRouteView[],
  whereUsed: WhereUsedEntry[] = [],
): SynthesisMap {
  const byProduct = new Map(routes.map((r) => [r.productId, r]));
  return buildSynthesisMap({
    focus: { id: focusId, name: focusId.toUpperCase(), slug: focusId },
    routeFor: (id) => byProduct.get(id),
    whereUsed,
  });
}

const layerOf = (map: SynthesisMap, id: string) => map.nodes.find((n) => n.id === id)?.layer;

function assertEdgesRunForward(map: SynthesisMap) {
  for (const edge of map.edges) {
    const from = layerOf(map, edge.from);
    const to = layerOf(map, edge.to);
    assert.ok(from !== undefined && to !== undefined, `edge ${edge.from}>${edge.to} has a missing end`);
    assert.ok(from! < to!, `edge ${edge.from}>${edge.to} runs from layer ${from} to ${to}`);
  }
}

test('a shared reagent sits at its longest distance, so its edge points forward', () => {
  // F is made from A (building block) and B (reagent); A is made from B.
  const a = summary('a');
  const b = summary('b');
  const map = mapFor('f', [
    route('r-f', 'f', [input('r-f', 0, 'building-block', a), input('r-f', 1, 'reagent', b)]),
    route('r-a', 'a', [input('r-a', 0, 'reagent', b)]),
  ]);

  assert.equal(layerOf(map, 'a'), -1);
  assert.equal(layerOf(map, 'b'), -2, 'B is upstream of A, so it moves to the deeper layer');
  assert.equal(layerOf(map, 'f'), 0);
  assertEdgesRunForward(map);
  assert.ok(map.edges.some((e) => e.from === 'b' && e.to === 'a'));
});

test('a removed input is never drawn, and the product that uses it is still drawn', () => {
  const live = summary('live');
  const removed = summary('gone', { deleted: true });
  const map = mapFor('f', [route('r-f', 'f', [input('r-f', 0, 'building-block', live), input('r-f', 1, 'reagent', removed)])]);

  assert.equal(layerOf(map, 'gone'), undefined, 'a removed product gets no node');
  assert.ok(!map.edges.some((e) => e.from === 'gone'), 'and no edge');
  assert.equal(layerOf(map, 'f'), 0, 'the live product is still shown');
  assert.equal(layerOf(map, 'live'), -1);
});

test('external inputs are per-route leaves at the layer of their consumer', () => {
  const a = summary('a');
  const map = mapFor('f', [
    route('r-f', 'f', [input('r-f', 0, 'building-block', a)]),
    route('r-a', 'a', [input('r-a', 0, 'reagent', undefined, 'Sodium hydride')]),
  ]);
  assert.equal(layerOf(map, 'ext:r-a-in-0'), -2);
  assertEdgesRunForward(map);
});

test('upstream drawing stops at MAP_DEPTH', () => {
  // A chain f <- p1 <- p2 <- p3 <- p4 is one input per step.
  const products = ['p1', 'p2', 'p3', 'p4'].map((id) => summary(id));
  const routes = [
    route('r-f', 'f', [input('r-f', 0, 'building-block', products[0])]),
    route('r-1', 'p1', [input('r-1', 0, 'building-block', products[1])]),
    route('r-2', 'p2', [input('r-2', 0, 'building-block', products[2])]),
    route('r-3', 'p3', [input('r-3', 0, 'building-block', products[3])]),
  ];
  const map = mapFor('f', routes);
  assert.equal(layerOf(map, 'p1'), -1);
  assert.equal(layerOf(map, 'p3'), -MAP_DEPTH);
  assert.equal(layerOf(map, 'p4'), undefined, 'one step beyond the limit is not drawn');
  assertEdgesRunForward(map);
});

test('a removed intermediate is dropped from traversal, so nothing downstream of it is reached', () => {
  // A feeds P, and P feeds Q. With P live, Q is reached through P; with P removed it is not.
  const routes = [
    route('r-p', 'p', [input('r-p', 0, 'building-block', summary('a'))]),
    route('r-q', 'q', [input('r-q', 0, 'building-block', summary('p', { deleted: true }))]),
  ];
  const edges = routeEdges(routes);

  assert.equal(traceConsumers('a', liveEdges(edges, () => true)).length, 2, 'control: both reached when P is live');

  const liveIds = new Set(['a', 'q']);
  assert.deepEqual(traceConsumers('a', liveEdges(edges, (id) => liveIds.has(id))), []);
});

test('a layout with a gap in layer numbers keeps every node inside the width', () => {
  const map: SynthesisMap = {
    nodes: [
      { id: 'f', label: 'F', detail: 'This product', kind: 'focus', layer: 0 },
      { id: 'q', label: 'Q', detail: 'Uses it · 2 steps', kind: 'catalogue', layer: 2 },
    ],
    edges: [],
  };
  const layout = layoutSynthesisMap(map);
  for (const node of layout.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), `${node.id} is placed`);
    assert.ok(node.x + layout.node.width <= layout.width, `${node.id} sits inside the drawing width`);
  }
});

test('upstream columns are placed to the left of the product, in layer order', () => {
  const a = summary('a');
  const map = mapFor('f', [route('r-f', 'f', [input('r-f', 0, 'building-block', a)])]);
  const layout = layoutSynthesisMap(map);
  const x = (id: string) => layout.nodes.find((n) => n.id === id)!.x;
  assert.ok(x('a') < x('f'));
});
