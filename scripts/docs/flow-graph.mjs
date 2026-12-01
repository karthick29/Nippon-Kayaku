/* ════════════════════════════════════════════════════════════════════
   Turns the flowchart text in implementation.mjs into React Flow data.

   The content keeps a small, readable subset of Mermaid's flowchart syntax
   (it diffs well and anyone can edit it); this module parses that subset and
   classifies every node and edge so the renderer can style them:

     flowchart TD | LR
     A["Label<br/>detail"]   step          A{"Question?"}   decision
     A --> B                 edge          A -- yes --> B   labelled edge
     A -.->|"note"| B        optional      A & B --> C      several sources
     A["Label"]:::screen     explicit card type (overrides the inferred one)

   Node kinds: start · step · decision · api · data · error · outcome.
   Edge tones: neutral · positive · negative · optional.
   ════════════════════════════════════════════════════════════════════ */

const NODE = String.raw`([A-Za-z][A-Za-z0-9_]*)\s*(?:\["((?:[^"]|"(?!\]))*)"\]|\{"((?:[^"]|"(?!\}))*)"\}|\[([^\]]*)\]|\{([^}]*)\})?(?::::([a-z]+))?`;
const NODE_RE = new RegExp('^' + NODE);
// -->   -.->   -- text -->   -- "text" -->   with an optional |text| after the arrow
const EDGE_RE = /^\s*(?:(-\.->|-->)|--\s*("[^"]*"|[^->"][^-]*?)\s*-->)(?:\|"?([^|"]*)"?\|)?\s*/;

function readNodeGroup(text) {
  // One or more node references joined by "&".
  const refs = [];
  let rest = text;
  for (;;) {
    const m = NODE_RE.exec(rest.trimStart());
    if (!m) break;
    const label = m[2] ?? m[3] ?? m[4] ?? m[5];
    refs.push({ id: m[1], label, decision: m[3] !== undefined || m[5] !== undefined, kind: m[6] });
    rest = rest.trimStart().slice(m[0].length);
    const amp = /^\s*&\s*/.exec(rest);
    if (!amp) break;
    rest = rest.slice(amp[0].length);
  }
  return { refs, rest };
}

const NEGATIVE = /^(no|missing|invalid|problem|fail|error)\b|^no\s*·/i;
const POSITIVE = /^(yes|ok|valid|success)\b/i;

function edgeTone(label, dotted) {
  if (dotted) return 'optional';
  if (!label) return 'neutral';
  if (NEGATIVE.test(label.trim())) return 'negative';
  if (POSITIVE.test(label.trim())) return 'positive';
  return 'neutral';
}

const plain = (label) => label.replace(/<br\s*\/?>/g, ' ');

function nodeKind(node, incoming, outgoing) {
  const text = plain(node.label ?? node.id);
  if (node.decision) return 'decision';
  if (incoming === 0) return 'start';
  if (/\b(401|403|404|422)\b|refus|error|notFound|Discard|Redirect to \/sign-in|Redirect to profile|Redirect to \/settings|Redirected/i.test(text)) return 'error';
  if (/\b(GET|POST|PATCH|DELETE)\b|\/api\//.test(text)) return 'api';
  if (/\brepo\b|repo\.|adapter|PostgreSQL|Prisma|localStorage|RDKit|WASM|audit/i.test(text) && !/→/.test(text)) return 'data';
  if (outgoing === 0) return 'outcome';
  return 'step';
}

/** Parses one flowchart into { direction, nodes, edges } with kinds and tones. */
/** Fallback for functional flows: only the shape of the graph is used. */
function functionalKind(node, incoming, outgoing) {
  if (node.decision) return 'check';
  if (incoming === 0) return 'trigger';
  if (outgoing === 0) return 'output';
  return 'process';
}

/**
 * Parses one flowchart into { direction, nodes, edges } with kinds and tones.
 * `audience: 'functional'` infers functional card types; the default infers technical ones.
 */
export function parseFlow(source, { audience = 'technical' } = {}) {
  const infer = audience === 'functional' ? functionalKind : nodeKind;
  const lines = source.split('\n').map((l) => l.trim()).filter(Boolean);
  const header = /^flowchart\s+(TD|TB|LR)/.exec(lines.shift() ?? '');
  if (!header) throw new Error(`Flow must start with "flowchart TD" or "flowchart LR":\n${source}`);
  const direction = header[1] === 'LR' ? 'LR' : 'TB';

  const nodes = new Map();
  const edges = [];
  const touch = (ref) => {
    const known = nodes.get(ref.id);
    if (!known) nodes.set(ref.id, { id: ref.id, label: ref.label ?? ref.id, decision: ref.decision, kind: ref.kind });
    else {
      if (ref.label !== undefined && known.label === known.id) Object.assign(known, { label: ref.label, decision: ref.decision });
      if (ref.kind) known.kind = ref.kind;
    }
  };

  for (const line of lines) {
    let { refs: from, rest } = readNodeGroup(line);
    if (from.length === 0) throw new Error(`Cannot read: ${line}`);
    from.forEach(touch);
    while (rest.trim()) {
      const e = EDGE_RE.exec(rest);
      if (!e) throw new Error(`Cannot read edge in: ${line}\n  at: ${rest}`);
      const dotted = e[1] === '-.->';
      const label = (e[3] ?? e[2] ?? '').replace(/^"|"$/g, '').trim() || undefined;
      const next = readNodeGroup(rest.slice(e[0].length));
      if (next.refs.length === 0) throw new Error(`Edge with no target in: ${line}`);
      next.refs.forEach(touch);
      for (const a of from) for (const b of next.refs) edges.push({ source: a.id, target: b.id, label, tone: edgeTone(label, dotted) });
      from = next.refs;
      rest = next.rest;
    }
  }

  const incoming = (id) => edges.filter((e) => e.target === id).length;
  const outgoing = (id) => edges.filter((e) => e.source === id).length;
  return {
    direction,
    nodes: [...nodes.values()].map((n) => {
      const [title, ...detail] = (n.label ?? n.id).split(/<br\s*\/?>/);
      const tidy = (t) => t.trim().replace(/\s*·$/, '');
      return { id: n.id, title: tidy(title), detail: detail.map(tidy).filter(Boolean), kind: n.kind ?? infer(n, incoming(n.id), outgoing(n.id)) };
    }),
    edges: edges.map((e, i) => ({ id: `e${i}`, ...e })),
  };
}
