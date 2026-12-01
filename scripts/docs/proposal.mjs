/* ════════════════════════════════════════════════════════════════════
   "ASTRA — Proposal" from VelBloomTech to Acme Chemicals
   (docs/proposal/VelBloomTech-ASTRA-Proposal.pdf).

   Fixed A4 pages, drawn edge to edge, in VelBloomTech's brand: deep green,
   leaf green and gold on warm white. Screenshots live in docs/proposal/screens
   (light theme, 2× resolution); the logo is docs/proposal/velbloomtech-logo.png.

   Facts here are taken from the product and its documentation. Commercial
   terms and contact details are deliberately not in this file — they go to
   the client separately.
   ════════════════════════════════════════════════════════════════════ */

const IMG = '../proposal/screens/';
// Transparent-background version of the supplied logo (velbloomtech-logo.png), so it sits on any page colour.
const LOGO = '../proposal/velbloomtech-logo-transparent.png';

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  hex: icon('<path d="M12 2 21 7v10l-9 5-9-5V7z"/><circle cx="12" cy="12" r="3"/>'),
  pen: icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  factory: icon('<path d="M2 20V9l6 4V9l6 4V4h8v16z"/><path d="M6 17h2"/><path d="M12 17h2"/><path d="M18 17h2"/>'),
  route: icon('<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/>'),
  chart: icon('<path d="M3 3v18h18"/><path d="M7 15v3"/><path d="M12 10v8"/><path d="M17 6v12"/>'),
  doc: icon('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>'),
  shield: icon('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>'),
  check: icon('<path d="m5 12 5 5 9-10"/>'),
  q: icon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17h.01"/>'),
};

/** A screenshot in a browser frame. Always full width; `height` only trims the bottom, never the sides. */
const frame = (file, title, { height } = {}) => `
  <figure class="shot">
    <div class="shot__bar"><span></span><span></span><span></span><em>${title}</em></div>
    <div class="shot__view" ${height ? `style="max-height:${height}"` : ''}><img src="${IMG}${file}" alt="${title}"></div>
  </figure>`;

const page = (body, { cls = '', n, footer = true } = {}) => `
  <section class="page ${cls}">
    ${body}
    ${footer ? `<footer class="foot"><span>VelBloomTech · ASTRA proposal for Acme Chemicals</span><span>${n}</span></footer>` : ''}
  </section>`;

const heading = (kicker, title, lede) => `
  <div class="kicker">${kicker}</div>
  <h2>${title}</h2>
  ${lede ? `<p class="lede">${lede}</p>` : ''}`;

const bullets = (items) => `<ul class="ticks">${items.map((t) => `<li>${I.check}<span>${t}</span></li>`).join('')}</ul>`;

export function proposalHtml({ date }) {
  const pages = [];

  /* 1 · Cover */
  pages.push(
    page(
      `
    <div class="cover__logo"><img src="${LOGO}" alt="VelBloomTech"></div>
    <div class="cover__text">
      <div class="kicker kicker--gold">Proposal</div>
      <h1>ASTRA<span>Chemical Intelligence Platform</span></h1>
      <p class="cover__for">Prepared for <b>Acme Chemicals</b></p>
    </div>
    <div class="cover__shot">${frame('dashboard.png', 'ASTRA · Dashboard', { height: '128mm' })}</div>
    <div class="cover__band">
      <div><small>Prepared by</small><b>VelBloomTech</b></div>
      <div><small>Date</small><b>${date}</b></div>
      <div><small>Version</small><b>1.0</b></div>
      <div><small>Classification</small><b>Confidential</b></div>
    </div>`,
      { cls: 'cover', footer: false },
    ),
  );

  /* 2 · Contents + executive summary */
  pages.push(
    page(
      `
    <div class="split split--contents">
      <div>
        <div class="kicker">Contents</div>
        <ol class="contents">
          <li><b>01</b>Executive summary</li>
          <li><b>02</b>The challenge</li>
          <li><b>03</b>ASTRA at a glance</li>
          <li><b>04</b>Product tour</li>
          <li><b>05</b>Technology and security</li>
          <li><b>06</b>What we deliver</li>
          <li><b>07</b>Roadmap and next steps</li>
        </ol>
      </div>
      <div>
        ${heading('01 · Executive summary', 'One place to find chemicals, suppliers and the risk between them')}
        <p>Acme Chemicals’ business teams spend real time answering four recurring questions: <i>who can make this molecule, what can this site actually do, what does our portfolio look like,</i> and <i>what is this made from — and what depends on it?</i> Today the answers sit in spreadsheets, visit reports and people’s heads.</p>
        <p><b>ASTRA</b> brings them together. It is a working, internal web platform in which teams search the catalogue by name, CAS number or <b>chemical structure</b>, see every qualified supplier and their capability, trace synthesis routes and single-source risk, and report on the portfolio — with role-based access and a complete audit trail.</p>
        <p>VelBloomTech has built version 1 and proposes to take it to production with Acme Chemicals: connect company sign-in, host it on your infrastructure with PostgreSQL, run acceptance testing with your teams, and continue with the roadmap in section 07.</p>
      </div>
    </div>
    <div class="stats">
      <div><b>4</b><span>business questions answered in one tool</span></div>
      <div><b>3</b><span>structure search modes: substructure, similarity, exact</span></div>
      <div><b>17</b><span>functional modules specified and documented</span></div>
      <div><b>65</b><span>acceptance test cases ready for your teams</span></div>
    </div>`,
      { n: pages.length + 1 },
    ),
  );

  /* 3 · Challenge */
  pages.push(
    page(
      `
    ${heading('02 · The challenge', 'The information exists — it just isn’t in one place', 'Sourcing, technical and management teams each hold part of the picture. Without a shared view, simple questions take days and real risks stay hidden.')}
    <div class="pains">
      <div class="pain"><b>Suppliers are hard to find</b><p>Finding every qualified supplier for a molecule means asking several people and reconciling lists.</p></div>
      <div class="pain"><b>Identifiers don’t line up</b><p>A molecule recorded under a trade name, a different CAS format or only as a drawing is easily missed.</p></div>
      <div class="pain"><b>Single-source risk is invisible</b><p>No one can quickly see that a commercial product depends on an intermediate with only one supplier.</p></div>
      <div class="pain"><b>Reporting is rebuilt by hand</b><p>Portfolio and capability reports are assembled again every time someone asks for them.</p></div>
    </div>
    <div class="kicker" style="margin-top:12mm">The four questions ASTRA answers</div>
    <div class="questions">
      <div>${I.q}<b>Who can make this molecule?</b><span>Search by name, CAS, synonym, formula or structure — and see every supplier.</span></div>
      <div>${I.factory}<b>What can this site actually do?</b><span>Staffing, 15 tracked capabilities, and what each site already supplies.</span></div>
      <div>${I.chart}<b>What does our portfolio look like?</b><span>Live dashboard, nine analytics charts and six standard reports.</span></div>
      <div>${I.route}<b>What is it made from — and what depends on it?</b><span>Synthesis routes, supply-risk warnings and where-used tracing.</span></div>
    </div>`,
      { n: pages.length + 1 },
    ),
  );

  /* 4 · At a glance */
  const caps = [
    [I.search, 'Chemical search', 'Name, synonym, CAS (with or without dashes), formula, application and supplier capability, ranked and highlighted.'],
    [I.hex, 'Structure search', 'Substructure with matched atoms highlighted, similarity with an adjustable threshold, and exact identity.'],
    [I.pen, 'ChemDraw-style editor', 'Draw, look up by name or CAS, or open ChemDraw/MOL files — with live formula, mass, cLogP and TPSA.'],
    [I.factory, 'Supplier capability', 'A 21-column supplier matrix per product and a full capability profile for every site.'],
    [I.route, 'Synthesis and supply risk', 'Routes drawn as reaction schemes, single-source warnings, loop prevention and where-used chains.'],
    [I.chart, 'Analytics', 'A live dashboard and nine charts across portfolio, footprint and capability depth.'],
    [I.doc, 'Reports and export', 'Six standard reports and every table exportable to CSV, Excel or PDF.'],
    [I.shield, 'Governance', 'Four roles enforced on every action, soft delete, and an append-only audit trail.'],
  ];
  pages.push(
    page(
      `
    ${heading('03 · ASTRA at a glance', 'Everything a chemical sourcing team needs, in one platform')}
    <div class="caps">${caps.map(([ic, t, d]) => `<div class="cap">${ic}<b>${t}</b><span>${d}</span></div>`).join('')}</div>
    ${frame('products.png', 'ASTRA · Products', { height: '86mm' })}`,
      { n: pages.length + 1 },
    ),
  );

  /* 5–11 · Product tour */
  const tour = (kicker, title, lede, shots, points) =>
    page(
      `
    ${heading(kicker, title, lede)}
    ${shots}
    <div class="points">${bullets(points)}</div>`,
      { n: pages.length + 1 },
    );

  pages.push(
    tour(
      '04 · Product tour · Search',
      'Find any chemical — by words or by structure',
      null,
      `<div class="pair">${frame('search.png', 'Text search · “chloro”', { height: '82mm' })}${frame('substructure.png', 'Substructure search · pyridine ring', { height: '82mm' })}</div>`,
      [
        'Text search matches names, synonyms, trade names, CAS numbers with or without dashes, formulae and suppliers — with the matched text highlighted.',
        'Filter by supplier capability: “products where at least one supplier has flow chemistry”.',
        'Structure search answers chemistry questions directly; matched atoms are highlighted on every result.',
        'Every search is a shareable link.',
      ],
    ),
  );
  pages.push(
    page(
      `
    ${heading('04 · Product tour · Product record', 'Everything about a product, on one page')}
    ${frame('product.png', 'Product · Vanillin', { height: '150mm' })}
    <div class="points points--2">
        ${bullets([
          'Identity, classification and synonyms.',
          'Structure with SMILES and InChIKey, exportable as SMILES, MOL, SVG or PNG.',
          'Calculated properties: exact mass, cLogP, TPSA, H-bond donors and acceptors, rings, stereocentres, elemental analysis.',
          'Supplying companies at a glance.',
          'Tabs for suppliers, synthesis, documents, change history and analytics — each with its own link.',
        ])}
    </div>`,
      { n: pages.length + 1 },
    ),
  );
  pages.push(
    tour(
      '04 · Product tour · Suppliers',
      'Know exactly what each supplier can do',
      null,
      `${frame('suppliers.png', 'Product · Supplier matrix', { height: '78mm' })}<div style="height:5mm"></div>${frame('company.png', 'Company · Equipment', { height: '78mm' })}`,
      [
        'The supplier matrix shows staffing, 11 capabilities, strength, presentation, capital and product codes — and exports exactly as shown.',
        'Each company profile shows its capability coverage, and what the site cannot do as clearly as what it can.',
      ],
    ),
  );
  pages.push(
    page(
      `
    ${heading('04 · Product tour · Synthesis and supply risk', 'See how products are made — and where supply is fragile')}
    ${frame('synthesis.png', 'Product · Synthesis', { height: '158mm' })}
    <div class="points points--2">
        ${bullets([
          'A warning appears when the preferred route depends on an input with a single supplier, or none.',
          'A synthesis map of inputs and downstream products, three steps each way.',
          'Each route drawn as a reaction scheme, with every input’s supply status.',
          'Routes can be entered by drawing the reaction; catalogue products are recognised automatically.',
          'Routes that would create a loop are refused, and new routes await chemist review.',
        ])}
    </div>`,
      { n: pages.length + 1 },
    ),
  );
  pages.push(
    tour(
      '04 · Product tour · Analytics and reports',
      'Answers for management, in the format they need',
      null,
      `<div class="pair">${frame('analytics.png', 'Analytics', { height: '86mm' })}${frame('reports.png', 'Reports', { height: '86mm' })}</div>`,
      [
        'Nine charts across portfolio, supplier footprint and capability depth, each with a table view.',
        'Six standard reports, including <b>Products Without a Supplier</b> — the gap list a sourcing team acts on.',
        'Export to CSV, Excel (with filters and a frozen header) or PDF (branded header and page numbers).',
      ],
    ),
  );
  pages.push(
    page(
      `
    ${heading('04 · Product tour · Governance', 'Controlled access and a complete record of change')}
    ${frame('roles.png', 'Settings · Roles and permissions', { height: '96mm' })}
    <div class="roles">
      <div><b>Viewer</b><span>Reads products, companies, reports and settings.</span></div>
      <div><b>Analyst</b><span>Also creates and edits products, updates companies, exports.</span></div>
      <div><b>Manager</b><span>Also deletes products, manages companies, reads the audit log.</span></div>
      <div><b>Administrator</b><span>Also manages settings and users.</span></div>
    </div>
    <div class="points">${bullets([
      'Permissions are enforced on every action on the server — hiding a button is never the control.',
      'Deletion is soft: records are hidden, never destroyed.',
      'An append-only audit log records every change with the old and new value, the person and the time.',
    ])}</div>`,
      { n: pages.length + 1 },
    ),
  );

  /* 12 · Technology */
  pages.push(
    page(
      `
    ${heading('05 · Technology and security', 'Modern, maintainable and built for Acme Chemicals’ infrastructure')}
    <div class="arch">
      <div class="arch__col"><small>People</small><div class="arch__box arch__box--soft">Business, sourcing and technical teams in the browser</div></div>
      <div class="arch__arrow">→</div>
      <div class="arch__col"><small>Application</small><div class="arch__box">Web application<br><i>Next.js · React · TypeScript</i></div><div class="arch__box">Role checks on every request<br><i>signed sessions · audit trail</i></div></div>
      <div class="arch__arrow">→</div>
      <div class="arch__col"><small>Chemistry and data</small><div class="arch__box">Chemistry engine<br><i>RDKit — structures, search, properties</i></div><div class="arch__box">Database<br><i>PostgreSQL (Prisma)</i></div></div>
    </div>
    <div class="cols3">
      <div><h3>Chemistry you can trust</h3><p>Structures are standardised by RDKit, the industry’s open-source chemistry toolkit, so one molecule is always stored one way. All 49 seeded structures are verified against PubChem by InChIKey, formula and weight.</p></div>
      <div><h3>Secure by design</h3><p>Signed, HTTP-only sessions; permissions checked on the server for every action; soft delete; append-only audit. Names typed into the editor never leave your network unless you enable it.</p></div>
      <div><h3>Ready for your environment</h3><p>Runs as a standard Node.js web application with PostgreSQL. It needs no third-party SaaS: chemistry runs inside the application, and the drawing editor is downloaded only when first opened.</p></div>
    </div>
    <div class="stack">
      <span>Next.js 15</span><span>React 19</span><span>TypeScript</span><span>PostgreSQL</span><span>Prisma</span><span>RDKit</span><span>Ketcher editor</span><span>TanStack Table</span><span>Recharts</span><span>Zod validation</span>
    </div>`,
      { n: pages.length + 1 },
    ),
  );

  /* 13 · Deliverables */
  pages.push(
    page(
      `
    ${heading('06 · What we deliver', 'A working platform, documented and tested', 'Version 1 is built and demonstrable today. It is delivered with the documentation your teams and auditors need.')}
    <div class="deliver">
      <div><b>ASTRA application</b><span>All modules in this proposal, with role-based access and audit.</span></div>
      <div><b>Database schema</b><span>Full PostgreSQL schema with seed data, behind the same interface as the demo store.</span></div>
      <div><b>Product requirements</b><span>Goals, users, requirements with status, risks and future scope.</span></div>
      <div><b>Functional specification</b><span>17 functional flows with business rules for every module.</span></div>
      <div><b>Implementation handbook</b><span>Architecture and request flows for every page, for your IT team.</span></div>
      <div><b>Acceptance test handbook</b><span>65 test cases with steps, expected results and pass/fail.</span></div>
    </div>
    <h3 class="sub">Quality built in</h3>
    <div class="quality">
      <div><b>0</b><span>type errors — strict TypeScript across the codebase</span></div>
      <div><b>49</b><span>seed structures verified against PubChem</span></div>
      <div><b>118</b><span>automated checks on how drawings are read</span></div>
      <div><b>65</b><span>manual acceptance cases for UAT</span></div>
    </div>`,
      { n: pages.length + 1 },
    ),
  );

  /* 14 · Roadmap + next steps */
  pages.push(
    page(
      `
    ${heading('07 · Roadmap and next steps', 'From working platform to production')}
    <div class="phases">
      <div class="phase phase--done"><small>Phase 1 · Complete</small><b>ASTRA version 1</b><ul><li>All modules in this proposal</li><li>Structure search and editor</li><li>Synthesis and supply risk</li><li>Documentation and test handbook</li></ul></div>
      <div class="phase"><small>Phase 2 · Production readiness</small><b>Go live</b><ul><li>Company single sign-on and password verification</li><li>Hosting on Acme Chemicals infrastructure</li><li>PostgreSQL with your data loaded</li><li>User acceptance testing with your teams</li></ul></div>
      <div class="phase"><small>Phase 3 · Enhancements</small><b>Grow with use</b><ul><li>Document storage and download</li><li>Company and user maintenance screens</li><li>Native Excel import</li><li>Database-level structure search at scale</li><li>Automated end-to-end tests</li></ul></div>
    </div>
    <h3 class="sub">Proposed next steps</h3>
    <ol class="steps">
      <li><b>Live demonstration</b><span>A walkthrough of ASTRA for sourcing, technical and management stakeholders.</span></li>
      <li><b>Agree production requirements</b><span>Hosting, single sign-on, and the data to load.</span></li>
      <li><b>User acceptance testing</b><span>Your teams run the 65-case test handbook against your data.</span></li>
      <li><b>Go live and support</b><span>Production launch, training and the Phase 3 backlog.</span></li>
    </ol>
    <p class="note">Commercial terms and timelines are provided under separate cover.</p>`,
      { n: pages.length + 1 },
    ),
  );

  /* 15 · Back cover */
  pages.push(
    page(
      `
    <div class="back__logo"><img src="${LOGO}" alt="VelBloomTech"></div>
    <div class="back__text">
      <h2>Thank you</h2>
      <p>We look forward to bringing ASTRA into production with Acme Chemicals.</p>
    </div>`,
      { cls: 'back', footer: false },
    ),
  );

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ASTRA — Proposal for Acme Chemicals</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=block">
<style>${CSS}</style></head><body>${pages.join('')}
<script>window.__ready = Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))]).then(() => 'ok');</script>
</body></html>`;
}

const CSS = `
  @page { size: A4; margin: 0; }
  :root { --green: #00683d; --green-2: #1f8f4e; --leaf: #7cc242; --gold: #c8930b; --gold-soft: #fbf3dc; --cream: #f8f7f5; --mint: #eef6ee;
          --ink: #10241a; --muted: #4f5f56; --faint: #8a988f; --line: #dfe6df; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: var(--ink); font: 10pt/1.55 'Inter', -apple-system, 'Segoe UI', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1, h2, h3, .kicker, .stats b, .quality b, .contents b { font-family: 'Plus Jakarta Sans', 'Inter', sans-serif; }
  .page { width: 210mm; height: 297mm; padding: 18mm 17mm 20mm; position: relative; overflow: hidden; page-break-after: always; background: #fff; }
  .page:last-child { page-break-after: auto; }
  .foot { position: absolute; left: 17mm; right: 17mm; bottom: 9mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: var(--faint); border-top: 1px solid var(--line); padding-top: 3mm; }
  .kicker { font-size: 8pt; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--green-2); margin-bottom: 3mm; }
  .kicker--gold { color: var(--gold); }
  h2 { font-size: 21pt; line-height: 1.18; letter-spacing: -0.02em; margin: 0 0 4mm; color: var(--ink); font-weight: 800; }
  h3 { font-size: 11pt; margin: 0 0 2mm; color: var(--green); }
  h3.sub { margin: 9mm 0 4mm; font-size: 12pt; }
  .lede { font-size: 11pt; color: var(--muted); margin: 0 0 7mm; max-width: 165mm; }
  p { margin: 0 0 3.5mm; }
  b { font-weight: 650; }

  /* screenshots in a browser frame */
  .shot { margin: 0; border: 1px solid #d5ddd6; border-radius: 9px; overflow: hidden; background: #fff; border-bottom-width: 2px; }
  .shot__bar { height: 7mm; display: flex; align-items: center; gap: 1.6mm; padding: 0 3mm; background: linear-gradient(180deg, #f6f8f5, #eef2ee); border-bottom: 1px solid #dfe6df; }
  .shot__bar span { width: 2.2mm; height: 2.2mm; border-radius: 50%; background: #d3dad3; }
  .shot__bar span:nth-child(1) { background: #f0a39a; } .shot__bar span:nth-child(2) { background: #f3d27a; } .shot__bar span:nth-child(3) { background: #9fd59a; }
  .shot__bar em { margin-left: 3mm; font-style: normal; font-size: 7.5pt; font-weight: 600; color: var(--muted); }
  .shot__view { overflow: hidden; }
  .shot__view img { display: block; width: 100%; height: auto; }

  /* cover */
  .cover { background: var(--cream); padding: 0; }
  .cover::before { content: ''; position: absolute; inset: auto -20% -12% -20%; height: 120mm; background: radial-gradient(ellipse at 50% 100%, #dcebd3 0%, rgba(220,235,211,0) 70%); }
  .cover__logo { position: absolute; top: 14mm; left: 0; right: 0; text-align: center; }
  .cover__logo img { width: 44mm; }
  .cover__text { position: absolute; top: 50mm; left: 20mm; right: 20mm; text-align: center; }
  .cover h1 { margin: 0; font-size: 44pt; line-height: 1; letter-spacing: -0.03em; color: var(--green); font-weight: 800; }
  .cover h1 span { display: block; margin-top: 3mm; font-size: 17pt; letter-spacing: -0.01em; color: var(--ink); font-weight: 600; }
  .cover__for { margin-top: 6mm; font-size: 12pt; color: var(--muted); }
  .cover__for b { color: var(--ink); }
  .cover__shot { position: absolute; left: 20mm; right: 20mm; top: 108mm; }
  .cover__band { position: absolute; left: 0; right: 0; bottom: 0; height: 30mm; background: var(--green); color: #fff; display: grid; grid-template-columns: repeat(4, 1fr); align-items: center; padding: 0 17mm; gap: 6mm; }
  .cover__band::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1.5mm; background: linear-gradient(90deg, var(--leaf), var(--gold)); }
  .cover__band small { display: block; font-size: 7pt; letter-spacing: .12em; text-transform: uppercase; color: #bfe3cc; }
  .cover__band b { font-size: 10.5pt; font-weight: 650; }

  /* contents + summary */
  .split--contents { display: grid; grid-template-columns: 52mm 1fr; gap: 12mm; }
  .contents { list-style: none; margin: 0; padding: 0; }
  .contents li { display: flex; gap: 4mm; align-items: baseline; padding: 3.2mm 0; border-bottom: 1px solid var(--line); font-weight: 550; }
  .contents b { color: var(--gold); font-size: 9pt; font-weight: 800; }
  .stats { position: absolute; left: 17mm; right: 17mm; bottom: 26mm; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; }
  .stats div, .quality div { background: var(--mint); border-radius: 10px; padding: 5mm; border-left: 3px solid var(--leaf); }
  .stats b, .quality b { display: block; font-size: 26pt; line-height: 1; color: var(--green); font-weight: 800; margin-bottom: 2mm; }
  .stats span, .quality span { font-size: 8.5pt; color: var(--muted); line-height: 1.4; display: block; }

  /* challenge */
  .pains { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
  .pain { border: 1px solid var(--line); border-radius: 10px; padding: 5mm; border-top: 3px solid var(--gold); }
  .pain b { display: block; font-size: 11pt; margin-bottom: 1.5mm; }
  .pain p { margin: 0; color: var(--muted); font-size: 9.5pt; }
  .questions { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
  .questions div { background: linear-gradient(135deg, var(--mint), #fff); border: 1px solid #d8e8d8; border-radius: 12px; padding: 6mm; position: relative; }
  .questions svg, .cap svg { width: 8mm; height: 8mm; stroke: var(--green-2); fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; display: block; margin-bottom: 3mm; }
  .questions b { display: block; font-size: 11.5pt; color: var(--green); margin-bottom: 1.5mm; font-family: 'Plus Jakarta Sans', sans-serif; }
  .questions span { color: var(--muted); font-size: 9.5pt; }

  /* capabilities */
  .caps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin-bottom: 8mm; }
  .cap { border: 1px solid var(--line); border-radius: 10px; padding: 4.5mm; background: #fff; }
  .cap svg { width: 7mm; height: 7mm; margin-bottom: 2.5mm; }
  .cap b { display: block; font-size: 9.8pt; margin-bottom: 1.2mm; color: var(--ink); }
  .cap span { font-size: 8.2pt; color: var(--muted); line-height: 1.45; display: block; }

  /* tour */
  .pair { display: grid; grid-template-columns: 1fr; gap: 5mm; }
  .points { margin-top: 7mm; }
  .ticks { list-style: none; margin: 0; padding: 0; display: grid; gap: 2.6mm; }
  .points--2 .ticks { grid-template-columns: 1fr 1fr; column-gap: 8mm; }
  .ticks li { display: flex; gap: 3mm; align-items: flex-start; font-size: 9.8pt; }
  .ticks svg { flex: 0 0 4.6mm; width: 4.6mm; height: 4.6mm; margin-top: .6mm; padding: .7mm; border-radius: 50%; background: var(--leaf); stroke: #fff; fill: none; stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
  .split--side { display: grid; grid-template-columns: 112mm 1fr; gap: 8mm; align-items: start; }
  .roles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3.5mm; margin-top: 7mm; }
  .roles div { border-radius: 10px; padding: 4mm; background: var(--mint); border-top: 3px solid var(--green-2); }
  .roles b { display: block; color: var(--green); margin-bottom: 1mm; }
  .roles span { font-size: 8.5pt; color: var(--muted); }

  /* technology */
  .arch { display: grid; grid-template-columns: 1fr 8mm 1fr 8mm 1fr; align-items: center; gap: 3mm; margin: 2mm 0 9mm; padding: 6mm; border-radius: 12px; background: var(--cream); border: 1px solid #ebe8e1; }
  .arch__col small { display: block; font-size: 7.5pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--gold); margin-bottom: 2mm; }
  .arch__box { background: #fff; border: 1px solid var(--line); border-left: 3px solid var(--green-2); border-radius: 8px; padding: 3mm 3.5mm; font-weight: 600; font-size: 9pt; margin-bottom: 2.5mm; }
  .arch__box:last-child { margin-bottom: 0; }
  .arch__box i { font-style: normal; font-weight: 400; color: var(--muted); font-size: 8pt; }
  .arch__box--soft { border-left-color: var(--gold); }
  .arch__arrow { font-size: 16pt; color: var(--green-2); text-align: center; }
  .cols3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7mm; }
  .cols3 p { font-size: 9.3pt; color: var(--muted); }
  .stack { display: flex; flex-wrap: wrap; gap: 2.5mm; margin-top: 8mm; }
  .stack span { padding: 1.6mm 3.5mm; border-radius: 99px; background: var(--gold-soft); color: #7a5a06; font-size: 8.5pt; font-weight: 600; }

  /* deliverables */
  .deliver { display: grid; grid-template-columns: 1fr 1fr; gap: 4.5mm; }
  .deliver div { border: 1px solid var(--line); border-radius: 10px; padding: 5mm; position: relative; padding-left: 15mm; }
  .deliver div::before { content: ''; position: absolute; left: 5mm; top: 5.5mm; width: 6mm; height: 6mm; border-radius: 50%; background: var(--leaf) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12 5 5 9-10'/%3E%3C/svg%3E") center/62% no-repeat; }
  .deliver b { display: block; font-size: 10.5pt; margin-bottom: 1mm; }
  .deliver span { font-size: 9pt; color: var(--muted); }
  .quality { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; }

  /* roadmap */
  .phases { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4.5mm; }
  .phase { border: 1px solid var(--line); border-radius: 12px; padding: 5mm; border-top: 4px solid var(--gold); }
  .phase--done { background: var(--mint); border-top-color: var(--green-2); }
  .phase small { display: block; font-size: 7.5pt; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-bottom: 1.5mm; }
  .phase b { display: block; font-size: 12pt; color: var(--green); margin-bottom: 2.5mm; font-family: 'Plus Jakarta Sans', sans-serif; }
  .phase ul { margin: 0; padding-left: 4.5mm; font-size: 9pt; color: var(--ink); }
  .phase li { margin-bottom: 1.4mm; }
  .steps { list-style: none; counter-reset: s; margin: 0; padding: 0; display: grid; gap: 3.5mm; }
  .steps li { counter-increment: s; display: grid; grid-template-columns: 10mm 1fr; column-gap: 3mm; align-items: start; }
  .steps li::before { content: counter(s); grid-row: span 2; width: 9mm; height: 9mm; border-radius: 50%; background: var(--green); color: #fff; display: grid; place-items: center; font-weight: 800; font-family: 'Plus Jakarta Sans', sans-serif; }
  .steps b { font-size: 10.5pt; }
  .steps span { color: var(--muted); font-size: 9.3pt; }
  .note { margin-top: 8mm; padding: 4mm 5mm; border-radius: 8px; background: var(--gold-soft); color: #6b4f05; font-size: 9pt; }

  /* back cover */
  .back { background: var(--cream); }
  .back::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 14mm; background: var(--green); }
  .back::before { content: ''; position: absolute; left: 0; right: 0; bottom: 14mm; height: 1.5mm; background: linear-gradient(90deg, var(--leaf), var(--gold)); }
  .back__logo { position: absolute; top: 108mm; left: 0; right: 0; text-align: center; }
  .back__logo img { width: 44mm; }
  .back__text { position: absolute; top: 140mm; left: 25mm; right: 25mm; text-align: center; }
  .back__text h2 { font-size: 28pt; color: var(--green); }
  .back__text p { font-size: 12pt; color: var(--muted); }
`;
