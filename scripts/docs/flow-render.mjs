/* ════════════════════════════════════════════════════════════════════
   The in-page renderer for the implementation-flow diagrams.

   build-pdf.mjs inlines `FLOW_SCRIPT` into the HTML. In the browser it finds
   every `.flow[data-graph]`, renders it with React Flow, measures the real
   node sizes, lays the graph out with dagre, sizes the frame to the result
   and resolves `window.__ready` once every diagram has painted — which is
   when the builder prints the PDF.

   `FLOW_CSS` styles the node cards and the legend; `KINDS` is shared with the
   legend markup so the two can't disagree.
   ════════════════════════════════════════════════════════════════════ */

const REACT = 'https://esm.sh/react@18.3.1';
const REACT_DOM = 'https://esm.sh/react-dom@18.3.1/client?deps=react@18.3.1';
const XYFLOW = 'https://esm.sh/@xyflow/react@12.3.6?deps=react@18.3.1,react-dom@18.3.1';
const DAGRE = 'https://esm.sh/@dagrejs/dagre@1.1.4';
export const XYFLOW_CSS = 'https://cdn.jsdelivr.net/npm/@xyflow/react@12.3.6/dist/style.css';

/** Card types for the technical document: colour, tint and a Lucide-style icon path. */
export const KINDS = {
  start: { label: 'Entry point', color: '#2563eb', tint: '#eff6ff', icon: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>' },
  step: { label: 'Step', color: '#475569', tint: '#f8fafc', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6"/>' },
  decision: { label: 'Decision', color: '#b45309', tint: '#fffbeb', icon: '<path d="M12 3 21 12 12 21 3 12z"/><path d="M12 9v3"/><path d="M12 15h.01"/>' },
  api: { label: 'API / server call', color: '#0f766e', tint: '#f0fdfa', icon: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>' },
  data: { label: 'Data & engines', color: '#1d4ed8', tint: '#eef2ff', icon: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>' },
  error: { label: 'Refused / redirected', color: '#dc2626', tint: '#fef2f2', icon: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>' },
  outcome: { label: 'Outcome', color: '#15803d', tint: '#f0fdf4', icon: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>' },
};

/** Card types for the functional document — what the system does, not how it is coded or clicked. */
export const FUNCTIONAL_KINDS = {
  trigger: { label: 'Trigger', color: '#2563eb', tint: '#eff6ff', icon: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>' },
  input: { label: 'Input', color: '#334155', tint: '#f1f5f9', icon: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>' },
  check: { label: 'Rule / check', color: '#b45309', tint: '#fffbeb', icon: '<path d="M12 3 21 12 12 21 3 12z"/><path d="m9 12 2 2 4-4"/>' },
  process: { label: 'System function', color: '#0f766e', tint: '#f0fdfa', icon: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/><path d="M9 1v3"/><path d="M15 1v3"/><path d="M9 20v3"/><path d="M15 20v3"/>' },
  data: { label: 'Data used', color: '#1d4ed8', tint: '#eef2ff', icon: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>' },
  exception: { label: 'Exception', color: '#dc2626', tint: '#fef2f2', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/>' },
  output: { label: 'Output', color: '#15803d', tint: '#f0fdf4', icon: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>' },
};

export const TONES = {
  neutral: { color: '#94a3b8', text: '#475569', tint: '#ffffff' },
  positive: { color: '#16a34a', text: '#15803d', tint: '#f0fdf4' },
  negative: { color: '#dc2626', text: '#b91c1c', tint: '#fef2f2' },
  optional: { color: '#94a3b8', text: '#64748b', tint: '#ffffff', dash: '5 4' },
};

export const FLOW_CSS = `
  .flow { position: relative; margin: 0 0 12pt; border: 1px solid #e2e8f0; border-radius: 12px; background: #fbfcfe; overflow: hidden; page-break-inside: avoid; }
  .flow__label { position: absolute; top: 8px; left: 12px; z-index: 5; font-size: 7.5pt; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
  .flow .react-flow__attribution { display: none; }
  .flow .react-flow__node { cursor: default; }
  /* No box-shadow: Chrome rasterises blurred shadows into grey slabs in a PDF. Depth comes from a heavier bottom border. */
  .fn { width: 196px; background: #fff; border: 1px solid #dfe5ee; border-bottom: 2px solid #d3dbe6; border-radius: 10px; padding: 8px 10px 9px 12px; position: relative;
        font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif; }
  .fn::before { content: ''; position: absolute; left: -1px; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--k); }
  .fn__tag { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 4px; padding: 1px 6px 1px 4px; border-radius: 99px;
             background: var(--t); color: var(--k); font-size: 8.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .fn__tag svg { width: 11px; height: 11px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .fn__title { font-size: 11.5px; line-height: 15px; font-weight: 600; color: #0f172a; letter-spacing: -0.005em; }
  .fn__detail { margin-top: 2px; font-size: 10px; line-height: 13.5px; color: #64748b; }
  .fn--decision { border-color: #fcd34d; background: linear-gradient(180deg, #fffdf5, #fff); }
  .fn--start { border-color: #bfdbfe; background: linear-gradient(180deg, #f5f9ff, #fff); }
  .fn--error { border-color: #fecaca; }
  .fn--outcome { border-color: #bbf7d0; }
  .fn .react-flow__handle { opacity: 0; width: 6px; height: 6px; min-width: 0; min-height: 0; border: 0; }
  .fe-label { position: absolute; pointer-events: none; padding: 1px 7px; border-radius: 99px; border: 1px solid; background: #fff;
              font: 650 9px/14px 'Inter', -apple-system, sans-serif; white-space: nowrap; }
  .legend { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7pt 14pt; margin: 10pt 0 6pt; }
  .legend__item { display: flex; align-items: center; gap: 8pt; font-size: 9pt; color: #334155; }
  .legend__swatch { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px 2px 5px; border-radius: 99px; font-size: 7.5pt; font-weight: 700;
                    letter-spacing: .06em; text-transform: uppercase; }
  .legend__swatch svg { width: 11px; height: 11px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .legend__edge { flex: 0 0 auto; width: 34px; height: 10px; }
`;

/** Legend markup, built from the same KINDS and TONES the diagrams use. */
export function legendHtml(kinds = KINDS, edges = { positive: 'Yes / allowed path', negative: 'No / refused path', neutral: 'Next step', optional: 'Optional or conditional' }) {
  const cards = Object.values(kinds)
    .map(
      (k) => `<div class="legend__item"><span class="legend__swatch" style="background:${k.tint};color:${k.color}"><svg viewBox="0 0 24 24">${k.icon}</svg>${k.label}</span></div>`,
    )
    .join('');
  const edge = (tone, label) => {
    const t = TONES[tone];
    return `<div class="legend__item"><svg class="legend__edge" viewBox="0 0 34 10"><line x1="1" y1="5" x2="27" y2="5" stroke="${t.color}" stroke-width="1.8" ${t.dash ? `stroke-dasharray="${t.dash}"` : ''}/><path d="M26 1.5 33 5 26 8.5z" fill="${t.color}"/></svg>${label}</div>`;
  };
  return `<div class="legend">${cards}${Object.entries(edges).map(([tone, label]) => edge(tone, label)).join('')}</div>`;
}

/** The module script placed in the page. */
export function flowScript(kinds = KINDS) {
  return `
import React, { useEffect, useLayoutEffect, useState } from '${REACT}';
import { createRoot } from '${REACT_DOM}';
import { ReactFlow, ReactFlowProvider, Handle, Position, MarkerType, Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useNodesInitialized, useReactFlow } from '${XYFLOW}';
import dagre from '${DAGRE}';

const h = React.createElement;
const KINDS = ${JSON.stringify(kinds)};
const TONES = ${JSON.stringify(TONES)};
// Page geometry in CSS px (96 dpi). Sections are given these exact widths in build-pdf.mjs,
// so what is measured on screen is what prints. A wide diagram can move its section onto a
// landscape page; the choice is made from measurements, not guessed.
const MM = 96 / 25.4;
const PAGE = {
  portrait: { width: Math.round(178 * MM) - 2, height: Math.round(261 * MM) },
  landscape: { width: Math.round(265 * MM) - 2, height: Math.round(180 * MM) },
};
const PAD = 26;
const MAX_PORTRAIT_FRAME = 820;
const fit = (width, height, bw, bh) => Math.min(1.08, (width - PAD * 2) / bw, (height - PAD * 2) / bh);

/**
 * Picks the orientation and frame height for one diagram. Prefers keeping the steps on the
 * same page as the diagram; lets them run onto the next page only when keeping them would
 * make the cards more than 15% smaller.
 */
function chooseFrame(frame, bw, bh) {
  const section = frame.closest('section');
  const flows = [...section.querySelectorAll('.flow')];
  if (flows.length > 1) {
    // Two-part sections stay portrait. The first part takes what is left under the section
    // heading (so the heading never sits alone on a page); later parts get most of a page.
    section.classList.remove('landscape');
    const header = frame.getBoundingClientRect().top - section.getBoundingClientRect().top;
    const height = flows[0] === frame ? PAGE.portrait.height - header - 16 : MAX_PORTRAIT_FRAME;
    return { width: PAGE.portrait.width, height };
  }
  const options = [];
  for (const orientation of ['portrait', 'landscape']) {
    section.classList.toggle('landscape', orientation === 'landscape');
    const top = section.getBoundingClientRect().top;
    const header = frame.getBoundingClientRect().top - top;
    const steps = section.getBoundingClientRect().bottom - section.querySelector('h3').getBoundingClientRect().top;
    const page = PAGE[orientation];
    const together = page.height - header - steps - 24;
    if (together > 160) options.push({ orientation, width: page.width, height: together, zoom: fit(page.width, together, bw, bh), spill: false });
    // The diagram gets the rest of the page and the steps continue on the next one.
    const alone = Math.min(MAX_PORTRAIT_FRAME, page.height - header - 16);
    options.push({ orientation, width: page.width, height: alone, zoom: fit(page.width, alone, bw, bh), spill: true });
  }
  const best = Math.max(...options.map((o) => o.zoom));
  const byZoom = (a, b) => b.zoom - a.zoom;
  const pick = options.filter((o) => !o.spill && o.zoom >= best * 0.85).sort(byZoom)[0] ?? options.sort(byZoom)[0];
  section.classList.toggle('landscape', pick.orientation === 'landscape');
  return pick;
}

function FlowNode({ data }) {
  const k = KINDS[data.kind];
  const lr = data.direction === 'LR';
  return h('div', { className: 'fn fn--' + data.kind, style: { '--k': k.color, '--t': k.tint } },
    h(Handle, { type: 'target', position: lr ? Position.Left : Position.Top, isConnectable: false }),
    h('div', { className: 'fn__tag' }, h('svg', { viewBox: '0 0 24 24', dangerouslySetInnerHTML: { __html: k.icon } }), k.label),
    h('div', { className: 'fn__title' }, data.title),
    data.detail.length ? h('div', { className: 'fn__detail' }, data.detail.join(' · ')) : null,
    h(Handle, { type: 'source', position: lr ? Position.Right : Position.Bottom, isConnectable: false }),
  );
}
const nodeTypes = { flow: FlowNode };

/**
 * Smooth-step edge whose label sits just before the arrowhead, on the edge's own last
 * segment. The default centre label lands on the trunk that sibling edges share, so the
 * labels of a decision's branches pile up on one line.
 */
function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data }) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14, offset: 18 });
  const t = TONES[data.tone];
  const lr = targetPosition === Position.Left;
  const x = lr ? targetX - 34 : targetX;
  const y = lr ? targetY : targetY - 20;
  return h(React.Fragment, null,
    h(BaseEdge, { id, path, markerEnd, style }),
    data.label ? h(EdgeLabelRenderer, null,
      h('div', { className: 'fe-label', style: { transform: 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px)', color: t.text, borderColor: t.color, background: t.tint } }, data.label),
    ) : null,
  );
}
const edgeTypes = { flow: FlowEdge };

function toEdges(graph) {
  return graph.edges.map((e) => {
    const t = TONES[e.tone];
    return {
      id: e.id, source: e.source, target: e.target, type: 'flow',
      data: { label: e.label, tone: e.tone },
      style: { stroke: t.color, strokeWidth: 1.6, strokeDasharray: t.dash },
      markerEnd: { type: MarkerType.ArrowClosed, color: t.color, width: 15, height: 15 },
    };
  });
}

function Laid({ graph, frame, onSize, onDone }) {
  const initialized = useNodesInitialized();
  const { getNodes, setNodes, setViewport } = useReactFlow();
  const [done, setDone] = useState(false);
  useLayoutEffect(() => {
    if (!initialized || done) return;
    const g = new dagre.graphlib.Graph();
    const lr = graph.direction === 'LR';
    g.setGraph({ rankdir: lr ? 'LR' : 'TB', nodesep: lr ? 16 : 26, ranksep: lr ? 70 : 48, edgesep: 14, marginx: 0, marginy: 0 });
    g.setDefaultEdgeLabel(() => ({}));
    const measured = getNodes();
    measured.forEach((n) => g.setNode(n.id, { width: n.measured.width, height: n.measured.height }));
    graph.edges.forEach((e) => g.setEdge(e.source, e.target));
    dagre.layout(g);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const placed = measured.map((n) => {
      const p = g.node(n.id);
      const x = p.x - n.measured.width / 2, y = p.y - n.measured.height / 2;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + n.measured.width); maxY = Math.max(maxY, y + n.measured.height);
      return { ...n, position: { x, y }, style: { ...n.style, opacity: 1 } };
    });
    const bw = maxX - minX, bh = maxY - minY;
    const box = chooseFrame(frame, bw, bh);
    const zoom = fit(box.width, box.height, bw, bh);
    setNodes(placed);
    onSize({ width: box.width, height: Math.ceil(bh * zoom + PAD * 2) });
    setViewport({ x: (box.width - bw * zoom) / 2 - minX * zoom, y: PAD - minY * zoom, zoom });
    setDone(true);
  }, [initialized, done]);
  useEffect(() => {
    if (!done) return;
    // Two frames: one for React Flow to re-render the edges, one to paint them.
    requestAnimationFrame(() => requestAnimationFrame(onDone));
  }, [done]);
  return null;
}

function Flow({ graph, frame, onDone }) {
  const [size, setSize] = useState({ width: PAGE.portrait.width, height: 1400 });
  const nodes = graph.nodes.map((n) => ({
    id: n.id, type: 'flow', position: { x: 0, y: 0 }, style: { opacity: 0 },
    data: { ...n, direction: graph.direction },
    draggable: false, selectable: false, connectable: false,
  }));
  return h('div', { style: { width: size.width, height: size.height } },
    h(ReactFlowProvider, null,
      h(ReactFlow, {
        defaultNodes: nodes, defaultEdges: toEdges(graph), nodeTypes, edgeTypes,
        nodesDraggable: false, nodesConnectable: false, elementsSelectable: false,
        panOnDrag: false, zoomOnScroll: false, zoomOnPinch: false, zoomOnDoubleClick: false, preventScrolling: false,
        minZoom: 0.2, maxZoom: 2, proOptions: { hideAttribution: true },
      },
        h(Background, { variant: BackgroundVariant.Dots, gap: 18, size: 1.1, color: '#dbe3ee' }),
        h(Laid, { graph, frame, onSize: setSize, onDone }),
      ),
    ),
  );
}

const frames = [...document.querySelectorAll('.flow[data-graph]')];
window.__ready = Promise.all(frames.map((frame) => new Promise((resolve) => {
  const graph = JSON.parse(frame.dataset.graph);
  const mount = document.createElement('div');
  frame.appendChild(mount);
  createRoot(mount).render(h(Flow, { graph, frame, onDone: resolve }));
}))).then(() => document.fonts.ready).then(() => 'ok', (e) => 'error: ' + e.message);
`;
}
