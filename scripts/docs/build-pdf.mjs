/* ════════════════════════════════════════════════════════════════════
   Builds the two PDF handbooks in docs/ from the content modules beside it:

     docs/ASTRA-Functional-Flows.pdf       ← functional-flows.mjs (behaviour and business rules)
     docs/proposal/VelBloomTech-ASTRA-Proposal.pdf ← proposal.mjs (screenshots in docs/proposal/screens)
     docs/ASTRA-Implementation-Flows.pdf   ← implementation.mjs
     docs/ASTRA-Test-Steps.pdf             ← test-steps.mjs

   `npm run docs:pdf`. Needs Google Chrome (or set CHROME_PATH) and network
   access: the diagrams are drawn with React Flow and laid out with dagre,
   both loaded from a CDN at build time (see flow-render.mjs). The flow text
   is parsed by flow-graph.mjs. The intermediate HTML is written to
   docs/.pdf-src/ so a diagram can be checked in a browser.
   ════════════════════════════════════════════════════════════════════ */

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFlow } from './flow-graph.mjs';
import { FLOW_CSS, FUNCTIONAL_KINDS, KINDS as KINDS_TECHNICAL, XYFLOW_CSS, flowScript, legendHtml } from './flow-render.mjs';
import { implementation } from './implementation.mjs';
import { accounts, testGroups } from './test-steps.mjs';
import { functionalFlows } from './functional-flows.mjs';
import { proposalHtml } from './proposal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs');
const SRC = path.join(OUT, '.pdf-src');
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=block';
const CHROME =
  process.env.CHROME_PATH ??
  [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find((p) => fs.existsSync(p));

const today = new Date().toISOString().slice(0, 10);
let revision = 'working tree';
try {
  revision = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
} catch {
  /* not a git checkout */
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');

/* ── Shared page chrome ─────────────────────────────────────────── */

const CSS = `
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  :root { --ink:#0f172a; --muted:#475569; --faint:#94a3b8; --line:#e2e8f0; --soft:#f8fafc; --brand:#2563eb; --brand-soft:#eff6ff; --ok:#15803d; }
  * { box-sizing: border-box; }
  html, body { margin:0; background:#fff; color:var(--ink); font:10pt/1.5 'Inter', -apple-system, 'Segoe UI', Roboto, sans-serif; }
  code, kbd { font-family: 'SF Mono', ui-monospace, Menlo, monospace; font-size: 8.6pt; background: var(--soft); border:1px solid var(--line); border-radius:3px; padding:0 3px; }
  kbd { font-weight:600; }
  h1 { font-size: 28pt; line-height:1.15; margin:0 0 8pt; letter-spacing:-0.02em; }
  h2 { font-size: 15pt; margin: 0 0 6pt; letter-spacing:-0.01em; }
  h3 { font-size: 11pt; margin: 14pt 0 6pt; break-after: avoid; }
  ol.steps li { break-inside: avoid; }
  .cover { height: 250mm; display:flex; flex-direction:column; justify-content:space-between; page-break-after: always; }
  .cover__brand { display:flex; align-items:center; gap:10pt; font-weight:700; letter-spacing:0.06em; }
  .cover__mark { width:28pt; height:28pt; border-radius:7pt; background:var(--brand); }
  .cover__kicker { color:var(--brand); font-weight:600; text-transform:uppercase; letter-spacing:0.12em; font-size:9pt; margin-bottom:10pt; }
  .cover__lede { font-size:12pt; color:var(--muted); max-width: 130mm; }
  .cover__meta { display:grid; grid-template-columns: max-content 1fr; gap:4pt 16pt; font-size:9pt; color:var(--muted); border-top:1px solid var(--line); padding-top:10pt; }
  .cover__meta b { color:var(--ink); font-weight:600; }
  .toc { page-break-after: always; }
  .toc ol { padding-left: 18pt; columns: 1; }
  .toc li { padding: 3pt 0; border-bottom: 1px dotted var(--line); }
  .toc li span { color: var(--faint); float:right; font-size:8.5pt; }
  section { page-break-before: always; width: 178mm; }
  section.landscape { width: 265mm; }
  @page wide { size: A4 landscape; margin: 14mm 16mm 16mm 16mm; }
  section.landscape { page: wide; }
  section.landscape .meta { margin: 2pt 0 8pt; }
  section.landscape .meta th, section.landscape .meta td { padding-top: 1pt; padding-bottom: 1pt; }
  section.landscape h3 { margin-top: 8pt; }
  section.landscape ol.steps { columns: 2; column-gap: 22pt; }
  section.landscape ol.steps li { margin-bottom: 3pt; }
  section.first { page-break-before: auto; }
  .eyebrow { color: var(--brand); font-weight:600; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .1em; }
  .meta { width:100%; border-collapse:collapse; margin: 6pt 0 12pt; font-size:8.8pt; }
  .meta th { text-align:left; width: 28mm; color:var(--muted); font-weight:600; vertical-align:top; padding:3pt 6pt 3pt 0; }
  .meta td { padding:3pt 0; vertical-align:top; }
  .meta code { word-break: break-all; }
  ol.steps { margin:0; padding-left: 16pt; }
  ol.steps li { margin: 0 0 5pt; padding-left: 3pt; }
  table.grid { width:100%; border-collapse:collapse; font-size:9pt; margin: 6pt 0 12pt; }
  table.grid th, table.grid td { border:1px solid var(--line); padding: 4pt 6pt; text-align:left; vertical-align:top; }
  table.grid th { background: var(--soft); font-weight:600; }
  .case { border:1px solid var(--line); border-radius:6pt; margin: 0 0 9pt; page-break-inside: avoid; }
  .case__head { display:flex; gap:8pt; align-items:baseline; padding: 6pt 9pt; background: var(--soft); border-bottom:1px solid var(--line); border-radius:6pt 6pt 0 0; }
  .case__id { font-family: 'SF Mono', ui-monospace, Menlo, monospace; font-weight:700; color: var(--brand); font-size: 8.8pt; }
  .case__title { font-weight:600; flex:1; }
  .case__role { font-size: 8pt; color: var(--muted); border:1px solid var(--line); border-radius: 99pt; padding: 0 6pt; background:#fff; }
  .case__body { display:grid; grid-template-columns: 1fr 1fr 22mm; }
  .case__col { padding: 6pt 9pt; }
  .case__col + .case__col { border-left: 1px solid var(--line); }
  .case__label { font-size:7.5pt; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color: var(--faint); margin-bottom: 3pt; }
  .case ol, .case ul { margin:0; padding-left: 13pt; }
  .case li { margin-bottom: 2pt; }
  .result { font-size: 8.5pt; color: var(--muted); line-height: 2; }
  .result span { display:inline-block; width:9pt; height:9pt; border:1px solid var(--faint); border-radius:2pt; vertical-align:-1pt; margin-right:4pt; }
  .goal { font-size: 11pt; color: var(--muted); margin: 0 0 8pt; }
  ul.rules { margin: 0; padding-left: 16pt; }
  ul.rules li { margin: 0 0 5pt; break-inside: avoid; }
  .note { border-left: 3pt solid var(--brand); background: var(--brand-soft); padding: 6pt 10pt; border-radius: 0 4pt 4pt 0; font-size: 9pt; margin: 8pt 0 12pt; }
`;

/** `flows`: false, or the card types the page's diagrams use. */
function page({ title, body, flows = false }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="${FONTS}">
${flows ? `<link rel="stylesheet" href="${XYFLOW_CSS}">` : ''}
<style>${CSS}${flows ? FLOW_CSS : ''}</style></head><body>${body}
${flows ? `<script type="module">${flowScript(flows)}</script>` : `<script>window.__ready = document.fonts.ready.then(() => 'ok');</script>`}
</body></html>`;
}

function cover({ kicker, title, lede, audience, technical = true }) {
  return `<div class="cover">
  <div class="cover__brand"><span class="cover__mark"></span>ASTRA · Acme Chemicals Chemical Intelligence</div>
  <div><div class="cover__kicker">${esc(kicker)}</div><h1>${esc(title)}</h1><p class="cover__lede">${lede}</p></div>
  <div class="cover__meta">
    <span>Audience</span><b>${esc(audience)}</b>
    <span>Date</span><b>${today}</b>
    ${technical ? `<span>Source revision</span><b>${esc(revision)}</b>
    <span>Environment</span><b>npm run dev · in-memory seed corpus (50 products, 22 companies, 9 routes)</b>` : ''}
  </div></div>`;
}

/* ── Document 1: implementation flows ───────────────────────────── */

function implementationDoc() {
  const toc = implementation.map((s) => `<li>${esc(s.title)} <span>${esc(s.route)}</span></li>`).join('');
  const sections = implementation
    .map(
      (s, i) => `<section class="${i === 0 ? 'first' : ''}">
  <div class="eyebrow">${String(i + 1).padStart(2, '0')} · Implementation</div>
  <h2>${esc(s.title)}</h2>
  <table class="meta">
    <tr><th>Route</th><td><code>${esc(s.route)}</code></td></tr>
    <tr><th>Permission</th><td>${esc(s.permission)}</td></tr>
    <tr><th>Key files</th><td>${s.files.map((f) => `<code>${esc(f)}</code>`).join(' · ')}</td></tr>
  </table>
  ${s.diagram
    .map(
      (d, n, all) =>
        `<div class="flow" data-graph="${attr(JSON.stringify(parseFlow(d)))}">${all.length > 1 ? `<div class="flow__label">Part ${n + 1} of ${all.length}</div>` : ''}</div>`,
    )
    .join('')}
  <h3>How it is implemented</h3>
  <ol class="steps">${s.steps.map((t) => `<li>${t}</li>`).join('')}</ol>
</section>`,
    )
    .join('');
  return page({
    title: 'ASTRA — Implementation Flows',
    body:
      cover({
        kicker: 'Implementation handbook',
        title: 'Implementation flows for every page and feature',
        lede: 'How each part of ASTRA works: the route, who may use it, a flow diagram of the request and the decisions it makes, and the implementation in numbered steps with the files involved.',
        audience: 'Engineers, technical reviewers and QA leads working on ASTRA',
      }) +
      `<div class="toc"><h2>Contents</h2><ol>${toc}</ol>
  <h2 style="margin-top:18pt">Reading the diagrams</h2>
  <p>Every card is one step of the request or interaction, labelled with what kind of step it is. Arrows show what happens next; coloured arrows are the two sides of a decision.</p>
  ${legendHtml()}
  <div class="note">Diagrams describe the code at the source revision on the cover. Rebuild with <code>npm run docs:pdf</code> after changing behaviour; the content lives in <code>scripts/docs/implementation.mjs</code>.</div></div>` +
      sections,
    flows: KINDS_TECHNICAL,
  });
}

/* ── Document 0: functional flows ───────────────────────────────── */

function functionalFlowsDoc() {
  const toc = functionalFlows.map((s) => `<li>${esc(s.title)}</li>`).join('');
  const sections = functionalFlows
    .map(
      (s, i) => `<section class="${i === 0 ? 'first' : ''}">
  <div class="eyebrow">${String(i + 1).padStart(2, '0')} · Functional flow</div>
  <h2>${esc(s.title)}</h2>
  <p class="goal">${esc(s.purpose)}</p>
  <table class="meta">
    <tr><th>Inputs</th><td>${esc(s.inputs)}</td></tr>
    <tr><th>Outputs</th><td>${esc(s.outputs)}</td></tr>
  </table>
  ${s.diagram
    .map(
      (d, n, all) =>
        `<div class="flow" data-graph="${attr(JSON.stringify(parseFlow(d, { audience: 'functional' })))}">${all.length > 1 ? `<div class="flow__label">Part ${n + 1} of ${all.length}</div>` : ''}</div>`,
    )
    .join('')}
  <h3>Business rules</h3>
  <ul class="rules">${s.rules.map((t) => `<li>${t}</li>`).join('')}</ul>
</section>`,
    )
    .join('');
  return page({
    title: 'ASTRA — Functional Flows',
    body:
      cover({
        kicker: 'Functional specification',
        title: 'What ASTRA does, module by module',
        lede: 'Each capability of ASTRA as a functional flow: what triggers it, the information it takes, the rules and checks it applies, the data it uses and what it produces — with the business rules in full.',
        audience: 'Product owners, business analysts and functional reviewers',
        technical: false,
      }) +
      `<div class="toc"><h2>Contents</h2><ol>${toc}</ol>
  <h2 style="margin-top:18pt">Reading the flows</h2>
  <p>Each flow starts at a <b>Trigger</b> and ends in an <b>Output</b> or an <b>Exception</b>. Between them are the inputs ASTRA receives, the rules it checks, the functions it performs and the data it relies on.</p>
  ${legendHtml(FUNCTIONAL_KINDS, { positive: 'Rule met', negative: 'Rule not met', neutral: 'Then', optional: 'Optional' })}
  <div class="note">This document describes behaviour, not screens or code. For click-by-click testing see <b>ASTRA-Test-Steps.pdf</b>; for implementation see <b>ASTRA-Implementation-Flows.pdf</b>.</div></div>` +
      sections,
    flows: FUNCTIONAL_KINDS,
  });
}

/* ── Document 2: steps to reproduce ─────────────────────────────── */

function testDoc() {
  const total = testGroups.reduce((n, g) => n + g.cases.length, 0);
  const toc = testGroups.map((g) => `<li>${esc(g.title)} <span>${g.cases.length} cases</span></li>`).join('');
  const setup = `<section class="first">
  <div class="eyebrow">Before you start</div>
  <h2>Set-up and accounts</h2>
  <ol class="steps">
    <li>From the repository root run <code>npm install</code> then <code>npm run dev</code>, and open <code>http://localhost:3000</code>.</li>
    <li>Data is the in-memory seed. Writes last until the dev server restarts — restart it to reset to a clean corpus between test runs.</li>
    <li>Sign in by clicking an account on the sign-in page. Any password of four or more characters is accepted (passwords are not verified in this version).</li>
    <li>Use a desktop window at least 1280 px wide unless a case says otherwise.</li>
  </ol>
  <h3>Seeded accounts</h3>
  <table class="grid"><tr><th>Name</th><th>Email</th><th>Role</th></tr>
  ${accounts.map(([n, e, r]) => `<tr><td>${esc(n)}</td><td><code>${esc(e)}</code></td><td>${esc(r)}</td></tr>`).join('')}</table>
  <h3>Role used in each case</h3>
  <p>“Any” means any active account. Where a role is named, sign in as that role — permission differences are part of what is being tested.</p>
</section>`;
  const groups = testGroups
    .map(
      (g, i) => `<section>
  <div class="eyebrow">${String(i + 1).padStart(2, '0')} · Steps to reproduce</div>
  <h2>${esc(g.title)}</h2>
  ${g.cases
    .map(
      (c) => `<div class="case">
    <div class="case__head"><span class="case__id">${esc(c.id)}</span><span class="case__title">${esc(c.title)}</span><span class="case__role">${esc(c.role)}</span></div>
    <div class="case__body">
      <div class="case__col"><div class="case__label">Steps</div><ol>${c.steps.map((s) => `<li>${s}</li>`).join('')}</ol></div>
      <div class="case__col"><div class="case__label">Expected result</div><ul>${c.expected.map((s) => `<li>${s}</li>`).join('')}</ul></div>
      <div class="case__col"><div class="case__label">Result</div><div class="result"><span></span>Pass<br><span></span>Fail</div></div>
    </div></div>`,
    )
    .join('')}
</section>`,
    )
    .join('');
  return page({
    title: 'ASTRA — Steps to Reproduce',
    body:
      cover({
        kicker: 'Test handbook',
        title: 'Steps to reproduce every page and feature',
        lede: `${total} test cases across ${testGroups.length} areas. Each case names the role to sign in as, the exact steps against the seeded data, and the result to expect, with space to record pass or fail.`,
        audience: 'QA testers, product owners and anyone verifying a release',
      }) +
      `<div class="toc"><h2>Contents</h2><ol><li>Set-up and accounts <span>start here</span></li>${toc}</ol></div>` +
      setup +
      groups,
  });
}

/* ── Print with headless Chrome ─────────────────────────────────── */

async function printAll(jobs) {
  if (!CHROME) throw new Error('Chrome not found — set CHROME_PATH.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-docs-'));
  const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--disable-extensions', 'about:blank'], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('Chrome did not start')), 20000);
      chrome.stderr.on('data', (d) => {
        buf += d;
        const m = buf.match(/ws:\/\/[^\s]+/);
        if (m) {
          clearTimeout(timer);
          resolve(m[0]);
        }
      });
    });
    const targets = await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) {
        pending.get(d.id)?.(d);
        pending.delete(d.id);
      }
    };
    const send = (method, params = {}) =>
      new Promise((r) => {
        const i = ++id;
        pending.set(i, (d) => r(d.result ?? d));
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    await send('Page.enable');
    await send('Runtime.enable');

    for (const { html, file, title, technical = true, footer: withFooter = true } of jobs) {
      const src = path.join(SRC, path.basename(file).replace(/\.pdf$/, '.html'));
      fs.writeFileSync(src, html);
      // Load the page and wait for its diagrams (React Flow and dagre come from a CDN, which is
      // occasionally slow); one retry before giving up.
      let state;
      for (let attempt = 1; attempt <= 2 && state !== 'ok'; attempt++) {
        await send('Page.navigate', { url: 'file://' + src });
        state = undefined;
        for (let i = 0; i < 160 && state === undefined; i++) {
          await new Promise((r) => setTimeout(r, 250));
          const loaded = await send('Runtime.evaluate', { expression: "document.readyState === 'complete' && !!window.__ready", returnByValue: true });
          if (loaded.result?.value) {
            const ready = await send('Runtime.evaluate', { expression: 'window.__ready', awaitPromise: true, returnByValue: true });
            state = ready.result?.value ?? 'no result';
          }
        }
        if (state !== 'ok') console.warn(`  ${file}: diagrams not ready (${state ?? 'timed out'})${attempt === 1 ? ', retrying' : ''}`);
      }
      if (state !== 'ok') throw new Error(`${file}: diagrams did not render. Is the network available for the CDN?`);
      const footer = `<div style="width:100%;font:7.5pt Inter,Arial,sans-serif;color:#94a3b8;padding:0 16mm;display:flex;justify-content:space-between"><span>${esc(title)} · ${today}${technical ? ` · ${esc(revision)}` : ''}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
      const pdf = await send('Page.printToPDF', {
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: withFooter,
        headerTemplate: '<div></div>',
        footerTemplate: footer,
      });
      fs.writeFileSync(path.join(OUT, file), Buffer.from(pdf.data, 'base64'));
      console.log(`✓ docs/${file}`);
    }
    ws.close();
  } finally {
    chrome.kill();
    setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500);
  }
}

fs.mkdirSync(SRC, { recursive: true });
await printAll([
  {
    html: proposalHtml({ date: new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }),
    file: 'proposal/VelBloomTech-ASTRA-Proposal.pdf',
    title: 'VelBloomTech — ASTRA proposal',
    footer: false,
  },
  { html: functionalFlowsDoc(), file: 'ASTRA-Functional-Flows.pdf', title: 'ASTRA — Functional Flows', technical: false },
  { html: implementationDoc(), file: 'ASTRA-Implementation-Flows.pdf', title: 'ASTRA — Implementation Flows' },
  { html: testDoc(), file: 'ASTRA-Test-Steps.pdf', title: 'ASTRA — Steps to Reproduce' },
]);
