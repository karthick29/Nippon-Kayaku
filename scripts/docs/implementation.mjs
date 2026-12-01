/* ════════════════════════════════════════════════════════════════════
   Content of "ASTRA — Implementation Flows" (docs/ASTRA-Implementation-Flows.pdf).

   One entry per page or functionality: where it lives, who may use it,
   a flow diagram (Mermaid), and the implementation in numbered steps.
   Edit here, then run `npm run docs:pdf`.
   ════════════════════════════════════════════════════════════════════ */

export const implementation = [
  {
    id: 'architecture',
    title: 'System architecture',
    route: 'All pages',
    permission: 'Signed in',
    files: ['src/middleware.ts', 'src/app/(app)/layout.tsx', 'src/server/repo/index.ts', 'src/server/chem/rdkit.ts'],
    diagram: [`flowchart TD
  B["Browser"] --> M{"Middleware:<br/>session cookie?"}
  M -- "no · page" --> S["Redirect to /sign-in"]
  M -- "no · API" --> E401["401 JSON"]
  M -- yes --> L["(app) layout · auth() verifies JWT"]
  L --> P["Server Component page"]
  L --> C["Client Components<br/>tables · forms · dialogs"]
  P --> R["repo · contract.ts"]
  C --> API["/api/* handlers · requirePermission()"]
  API --> R
  API --> RD["RDKit.js WASM (server only)"]
  P --> RD
  R --> MEM["In-memory adapter (default)"]
  R -.->|"ASTRA_DATA_SOURCE=prisma"| PG["Prisma · PostgreSQL"]
  C -.->|"first open only"| K["Ketcher editor + Indigo WASM"]`],
    steps: [
      'Every request first passes the edge middleware, which only checks that the <code>astra.session</code> cookie exists. Pages without it redirect to <code>/sign-in?from=…</code>; API calls get a 401 JSON envelope.',
      'The <code>(app)</code> layout calls <code>auth()</code>, which verifies the signed JWT on the Node runtime and renders the app shell (sidebar, topbar, command palette).',
      'Pages are React Server Components. They read data through the single <code>repo</code> object — never an adapter directly — so the in-memory corpus and PostgreSQL behave identically.',
      'Interactive parts (tables, wizards, dialogs) are Client Components that call the <code>/api/*</code> route handlers. Every handler re-checks permission with <code>requirePermission()</code>; hiding a button in the UI is never the control.',
      'Chemistry runs on the server: RDKit.js (WASM) is loaded once per process for depiction, canonical SMILES, InChIKey, properties and structure search. Every molecule is freed through <code>withMol()</code>.',
      'The Ketcher drawing editor (~3.3 MB) is downloaded only when someone first opens it, and one editor instance is reused for the page’s lifetime.',
    ],
  },
  {
    id: 'auth',
    title: 'Sign in, session and sign out',
    route: '/sign-in',
    permission: 'Public',
    files: ['src/app/sign-in/SignInForm.tsx', 'src/server/actions/auth.ts', 'src/server/auth.ts', 'src/middleware.ts'],
    diagram: [`flowchart TD
  A["Open any page"] --> B{"Session cookie?"}
  B -- yes --> J["Page renders"]
  B -- no --> C["Redirect to /sign-in?from=path"]
  C --> D["Pick an account or type email + password<br/>→ signInAction"]
  D --> F{"Email known and active?<br/>Password ≥ 4 chars?"}
  F -- no --> G["Field error on the form"]
  F -- yes --> H["Sign JWT (HS256, 8 h) · HttpOnly cookie<br/>audit 'signed in'"]
  H --> I["Redirect to 'from' or /dashboard"]
  I --> J
  J --> K["Avatar → Sign out<br/>cookie cleared → /sign-in"]`],
    steps: [
      'The sign-in page lists the seeded directory; clicking an account fills the email field.',
      'The form posts to the <code>signInAction</code> Server Action, which calls <code>signIn(email, password)</code>.',
      'The user is looked up by email. Unknown or deactivated accounts return a field error. <b>Passwords are not verified</b> — any password of four or more characters is accepted (a documented demo seam in <code>src/server/auth.ts</code>).',
      'On success a JWT (subject, name, email, role, title) is signed with <code>AUTH_SECRET</code> (falling back to a development secret) and stored in the HttpOnly <code>astra.session</code> cookie for eight hours.',
      'A “signed in” entry is written to the audit log and the browser is redirected to the page it originally asked for.',
      'Signing out clears the cookie; the next request is redirected to <code>/sign-in</code> by the middleware.',
    ],
  },
  {
    id: 'shell',
    title: 'App shell, command palette and theme',
    route: 'Every signed-in page',
    permission: 'Signed in',
    files: ['src/components/shell/AppShell.tsx', 'Sidebar.tsx', 'Topbar.tsx', 'CommandPalette.tsx', 'ThemeProvider.tsx'],
    diagram: [`flowchart TD
  A["App shell"] --> B["Sidebar<br/>groups · live counts · collapse"]
  A --> C["Topbar<br/>search · Add Product · theme · avatar"]
  C --> D{"⌘K · Ctrl K · /"}
  D --> E["Command palette"]
  E --> F["Typing: debounce 140 ms → /api/search<br/>grouped hits + 'matched on' · ↑ ↓ ↵"]
  E --> I["Empty: recent searches,<br/>navigation, actions"]
  C --> J["Theme → data-theme on html<br/>saved in localStorage"]`],
    steps: [
      'The shell is a two-column grid: a sticky sidebar and the page. Below 900 px the sidebar becomes a drawer opened from the topbar menu button.',
      'Sidebar groups are labelled by intent; Products and Companies show live counts from the repository.',
      '<code>⌘K</code>, <code>Ctrl K</code> or <code>/</code> (when not typing) opens the command palette. Input is debounced 140 ms and sent to <code>GET /api/search</code>, which scores products, companies, applications and locations and reports which field matched.',
      'Results are keyboard-navigable; Enter opens the selected item. Recent searches are kept in <code>localStorage</code>, not on the server.',
      'Theme and density are applied as <code>data-*</code> attributes on <code>&lt;html&gt;</code> before first paint, so there is no flash on load.',
      'The topbar “Add Product” button is shown only to roles with <code>product:create</code>.',
    ],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    route: '/dashboard',
    permission: 'product:read',
    files: ['src/app/(app)/dashboard/page.tsx', 'DashboardSearch.tsx', 'src/components/charts/*', 'repo.dashboard()'],
    diagram: [`flowchart LR
  A["GET /dashboard"] --> B["Header · greeting + Reports"]
  A --> C["Suspense → repo.dashboard()<br/>one aggregate call"]
  C --> E["Hero search → /search?q=…"]
  C --> F["6 KPI tiles → filtered lists"]
  C --> G["Status stack + additions over time"]
  C --> H["Application · city · top companies"]
  C --> I["Latest products with structures"]
  C --> J["Recent activity (audit)"]
  G --> K["Table view toggle on every chart"]
  H --> K`],
    steps: [
      'The page renders its header immediately and streams the body inside its own Suspense boundary (there is deliberately no route-level <code>loading.tsx</code>, which would break 404 status codes).',
      '<code>repo.dashboard()</code> returns every metric and series in one call: totals, by-status, by-application, by-city, top companies, rolling 12-month additions, recent products and activity.',
      'KPI tiles link to the matching filtered list, e.g. Commercial → <code>/products?status=Commercial</code>.',
      'Charts use the validated palette in fixed order. Every chart has visible value labels and a table view toggle for accessibility; bars carry serialisable <code>href</code>s (not callbacks) so they can cross the server/client boundary.',
      'Latest products show an RDKit depiction of each molecule; Recent activity shows the same number of audit entries so the two cards end level.',
    ],
  },
  {
    id: 'search-text',
    title: 'Search Chemicals — text search and filters',
    route: '/search',
    permission: 'product:read',
    files: ['src/app/(app)/search/page.tsx', 'SearchControls.tsx', 'src/lib/search-core.ts', 'ProductResultCard.tsx'],
    diagram: [`flowchart TD
  A["Type in the search box"] --> B["router.replace(?q=…) — one history entry"]
  B --> C["Server page re-renders"]
  C --> D["search-core scores name, CAS (digits only),<br/>synonyms, formula, application, company, capability"]
  D --> E["Apply facets: status · application · category ·<br/>location · supplier capability"]
  E --> F["Sort: best match · name · CAS ·<br/>most suppliers · recently added"]
  F --> G{"Results?"}
  G -- yes --> H["Grid or list of result cards<br/>structure thumbnail · formula · tags · suppliers"]
  G -- "no, filters on" --> I["'Clear a filter' empty state"]
  G -- "no query match" --> J["Suggestions to broaden the search"]
  H --> K["View Details → /products/slug"]`],
    steps: [
      'Every piece of search state — query, mode, filters, sort, view — lives in the URL, so a result set is shareable and survives Back.',
      'Typing updates the URL with <code>router.replace</code> inside a transition, so the current results stay visible while the next set streams in.',
      'Scoring is in <code>src/lib/search-core.ts</code>: exact and prefix matches outrank fuzzy ones; CAS numbers match with or without hyphens; synonyms and molecular formulae match too.',
      'Facets include <b>supplier capability</b> — e.g. “products where at least one supplier has flow chemistry”.',
      'Each result card shows the molecule drawing, CAS and formula (with subscripts), status and tags, and the companies that can supply it, with the matched text highlighted.',
    ],
  },
  {
    id: 'search-structure',
    title: 'Structure search — substructure, similarity, exact',
    route: '/search?mode=substructure | similarity | exact',
    permission: 'product:read',
    files: ['src/app/(app)/search/page.tsx', 'src/server/chem/structure-search.ts', 'src/app/api/structure/search/route.ts'],
    diagram: [`flowchart TD
  A["Choose mode tab"] --> B["Enter SMILES / SMARTS<br/>or Draw · or pick an example chip"]
  B --> C["URL ?mode=…&q=…&threshold=…"]
  C --> D["runStructureSearch()"]
  D --> E{"Query parses?"}
  E -- no --> F["Reason shown in page<br/>e.g. SMARTS only in substructure"]
  E -- yes --> G{"Mode"}
  G -- Substructure --> H["Match every product structure<br/>highlight matched atoms · coverage %"]
  G -- Similarity --> I["Morgan fingerprints · Tanimoto ≥ threshold<br/>'N% similar'"]
  G -- Exact --> J["InChIKey equality<br/>'Exact match' / 'Same connectivity'"]
  H & I & J --> K["Result cards with large highlighted depiction<br/>+ count of products without a structure"]`],
    steps: [
      'The same page switches mode with a segmented control; the mode, query and similarity threshold are URL parameters.',
      'The query can be typed, pasted from PubChem or ChemDraw, chosen from example chips (all real hits), or drawn in the structure editor.',
      'The server parses the query with RDKit. Substructure mode accepts SMARTS; other modes need a molecule. A bad query shows its reason in the page, never an error screen.',
      'Matching runs in memory against every stored structure (milliseconds for this catalogue). Substructure hits are drawn with the matched atoms highlighted; similarity reports Tanimoto %; exact compares InChIKeys and distinguishes stereoisomers.',
      'WASM traps (e.g. pathological input) are caught, the RDKit module is reloaded, and the caller gets a 422 — never a 500.',
    ],
  },
  {
    id: 'editor',
    title: 'Structure editor (Ketcher) — draw, open, look up, analyse',
    route: 'Dialog on Search, Add/Edit Product, Route editor',
    permission: 'product:read (to open) · writes follow the host page',
    files: ['src/components/chem/StructureEditorDialog.tsx', 'KetcherCanvas.tsx', 'src/lib/drawing.ts', '/api/structure/{molfile,check,properties,lookup}'],
    diagram: [`flowchart TD
  A["Draw / Draw structure / Edit drawing"] --> B["import('./KetcherCanvas')<br/>first open only"]
  B --> C["Attach the single parked editor"]
  C --> D{"Starting structure?"}
  D -- yes --> E["GET /api/structure/molfile<br/>load, then clear undo history"]
  D -- no --> F["Empty canvas"]
  E --> G["Ready"]
  F --> G
  G --> H["Draw or paste"]
  G --> I["Name / CAS → Draw it<br/>GET /api/structure/lookup"]
  G --> J["Open or drop a file<br/>MOL · SDF · CDXML · CDX · KET"]
  H --> K["change → 350 ms → /api/structure/properties<br/>analysis strip"]
  I --> K
  J --> K`, `flowchart TD
  L["Use structure"] --> M["Read drawing as KET · inspectDrawing()"]
  M --> N{"Unchanged?"}
  N -- yes --> O["Return the original string"]
  N -- no --> P{"Reaction, query features<br/>or empty?"}
  P -- "problem" --> Q["Message in footer<br/>dialog stays open"]
  P -- ok --> R["getSmiles / getSmarts"]
  R --> S["GET /api/structure/check (RDKit)"]
  S --> T["Canonical SMILES → the field"]
  U["Cancel · ✕ · Esc"] --> V{"Changed?"}
  V -- yes --> W["Discard your drawing?"]
  V -- no --> X["Close"]`],
    steps: [
      'The editor is loaded with a dynamic <code>import()</code> on first open, mounted once, and parked off-screen between opens (Ketcher leaks listeners if remounted).',
      'An existing structure is loaded as an RDKit molfile from <code>/api/structure/molfile</code> — not as SMILES — so stereochemistry and unspecified double bonds survive. The undo history is cleared after loading.',
      '<b>Name lookup:</b> “Name or CAS number” → <code>/api/structure/lookup</code> matches a catalogue product name, synonym or CAS exactly and draws it; close matches are offered as chips. Outside names go to OPSIN only when <code>ASTRA_NAME_LOOKUP=opsin</code> is set.',
      '<b>Open file:</b> the header button or drag-and-drop loads a structure file as an undoable edit. Because Ketcher fails silently on unreadable text, success is judged by comparing the drawing before and after.',
      '<b>Analysis strip:</b> 350 ms after each edit the drawing is sent to <code>/api/structure/properties</code>; formula, molecular weight, exact mass, cLogP, TPSA, H-bond counts, rotatable bonds and elemental analysis update. It is advisory and never changes what is returned.',
      '<b>Use structure:</b> the drawing is read as KET and inspected. An unchanged drawing returns the original string exactly. Reactions are refused; query features (atom lists, “any” bonds) become SMARTS in substructure search and are refused elsewhere. The result is confirmed by RDKit via <code>/api/structure/check</code> before the dialog closes.',
      'Leaving with Cancel, ✕ or Escape asks before discarding a changed drawing.',
    ],
  },
  {
    id: 'products-list',
    title: 'Products — table, bulk actions, import and export',
    route: '/products',
    permission: 'product:read · create/update/delete per action',
    files: ['src/app/(app)/products/page.tsx', 'ProductsTable.tsx', 'ImportDialog.tsx', 'src/components/data-table/DataTable.tsx', 'src/lib/export.ts'],
    diagram: [`flowchart TD
  A["GET /products → repo.listProducts()"] --> C["DataTable<br/>sort · resize · columns · paging · filters"]
  C --> E["Select rows"]
  E --> F["Bulk edit<br/>POST /api/products/bulk"]
  E --> G["Delete → confirm<br/>DELETE /api/products/bulk (soft)"]
  C --> H["Row menu<br/>view · edit · duplicate · delete"]
  C --> I["Export<br/>CSV / Excel of what is shown"]
  C --> J["Import CSV"]
  J --> K["Validate every row → preview pass/fail<br/>→ create valid rows only"]`],
    steps: [
      'The server page reads filters from the URL and fetches a page of <code>ProductRow</code>s (product + supplier count and names).',
      'TanStack Table provides sorting, column resize, a column-visibility menu (Formula is hidden by default) and pagination. Formulae render with subscripts.',
      'Selection is enabled only for roles that can edit or delete. Selecting rows shows a bulk bar: <b>Bulk edit</b> sets status, application or category on all selected rows; <b>Delete</b> soft-deletes after confirmation. Both write audit entries.',
      'Export runs in the browser against the rows and columns currently shown: CSV, or Excel via ExcelJS with a frozen header and autofilter.',
      'Import accepts CSV with the template columns (Product Name, CAS Number, Molecular Formula, SMILES, Application, Category, Status, Description). Every row is validated and previewed; only valid rows are created. The preview cannot be skipped.',
    ],
  },
  {
    id: 'product-new',
    title: 'Add product — three-step wizard',
    route: '/products/new',
    permission: 'product:create (others are redirected to /products)',
    files: ['src/app/(app)/products/new/ProductWizard.tsx', 'src/components/chem/StructureField.tsx', 'src/lib/validation.ts', 'POST /api/products'],
    diagram: [`flowchart TD
  A["Open /products/new"] --> B{"Saved draft?"}
  B -- yes --> C["Restore + toast"]
  B -- no --> D
  C --> D["Step 1 · Basic information<br/>SMILES typed or drawn → live preview"]
  D --> G{"Next: Zod validates"}
  G -- invalid --> D
  G -- valid --> H["Step 2 · Company mapping"]
  H --> I["Step 3 · Review → POST /api/products"]
  I --> K{"422 field errors?"}
  K -- yes --> L["Show on fields · jump to owning step"]
  L --> D
  K -- no --> M["Clear draft → /products/slug"]`],
    steps: [
      'React Hook Form with the shared Zod schemas from <code>lib/validation.ts</code> — the same schemas the API uses.',
      'Moving forward validates the current step; moving back is always allowed. The draft autosaves to <code>localStorage</code> every 600 ms and is restored on return.',
      'CAS numbers are checksum-validated (e.g. 501-53-2 is rejected; 501-53-1 is valid).',
      'The structure is optional. Typing or drawing it shows a live server-side depiction with formula and weight; if they disagree with what was typed, one click replaces them.',
      'The server canonicalises the SMILES and derives the InChIKey before storing. Server-only failures (bad SMILES) come back as 422 field errors and the wizard jumps to the step that owns the field.',
    ],
  },
  {
    id: 'product-detail',
    title: 'Product profile — Overview, Companies, Documents, History, Analytics',
    route: '/products/[slug]?tab=…',
    permission: 'product:read',
    files: ['src/app/(app)/products/[slug]/page.tsx', 'ProductCompaniesTable.tsx', 'StructureExport.tsx', 'structureProperties()'],
    diagram: [`flowchart LR
  A["GET /products/slug"] --> B{"Exists?"}
  B -- no --> C["notFound() → real 404"]
  B -- yes --> E{"Which tab? (?tab=)<br/>header: Edit · More menu"}
  E -- overview --> F["Details · structure + export ·<br/>calculated properties · suppliers"]
  E -- companies --> G["21-column supplier table"]
  E -- synthesis --> H["Routes and where-used"]
  E -- documents --> I["Metadata, download disabled"]
  E -- history --> J["Audit with field diffs"]
  E -- analytics --> K["Supply base, capability,<br/>staff and PhD depth"]`],
    steps: [
      'The active tab is in the URL (<code>?tab=companies</code>), so a link to a specific tab can be shared.',
      'Overview shows the structure drawn by RDKit with SMILES and InChIKey, plus export buttons: Copy SMILES, MOL (RDKit molfile), SVG and PNG (black on white, PNG at 3×).',
      '<b>Calculated properties</b> are computed by RDKit at render time: exact mass, cLogP, TPSA, H-bond donors/acceptors, rotatable bonds, rings, heavy atoms, stereocentres and elemental analysis. They are labelled as estimates.',
      'The Companies tab is the sourcing view: 21 columns with a sticky company column, per-column resize, visibility menu, zero shown as a dash, and an export that mirrors the screen.',
      'Documents are metadata only; the download control is disabled by design. History lists the product’s audit entries with before/after values.',
    ],
  },
  {
    id: 'synthesis',
    title: 'Synthesis tab — map, routes, reaction scheme, where-used',
    route: '/products/[slug]?tab=synthesis',
    permission: 'product:read · edit routes: product:update',
    files: ['SynthesisTab.tsx', 'SynthesisMap.tsx', 'RouteEditor.tsx', 'src/lib/synthesis.ts', 'src/server/synthesis.ts', 'src/server/chem/reaction.ts'],
    diagram: [`flowchart TD
  A["Synthesis tab"] --> B["Routes · where-used · map"]
  B --> C{"Preferred route has a<br/>single/no-supplier input?"}
  C -- yes --> D["Supply-risk callout"]
  B --> E["Map: inputs ← product → uses"]
  B --> F["Route cards"]
  F --> G["Reaction scheme from inputs"]
  F --> H["Inputs: structure · CAS · role · supply"]
  B --> I["Used in: chain of intermediates"]`, `flowchart TD
  J["Add / Edit route (product:update)"] --> K["Route editor: name · review · preferred · notes · inputs"]
  K --> L["Draw reaction"]
  L --> L2["GET /api/structure/reaction<br/>left → building blocks · over arrow → reagents"]
  L2 --> K
  K --> M["Save → POST or PATCH"]
  M --> N{"Unknown product, self-input<br/>or loop?"}
  N -- yes --> O["422 under the exact field"]
  N -- no --> P["Saved + audit → refresh"]`],
    steps: [
      'A route is a list of inputs, each either a catalogue product (linked, with supplier count) or an external substance (name, CAS, SMILES; supply not tracked), with a role: building block, reagent, catalyst or solvent.',
      'The supply-risk callout appears only when the preferred route depends on a catalogue input with one or zero mapped suppliers.',
      'The <b>reaction scheme</b> on each route card is derived from the inputs — building blocks joined by “+”, an arrow labelled with reagents/catalysts/solvents, then the product. Nothing extra is stored, so it cannot disagree with the table.',
      '<b>Draw reaction</b> in the route editor opens the structure editor with arrow and “+” tools. The drawn reaction SMILES is read by <code>/api/structure/reaction</code>: left of the arrow → building blocks, over it → reagents; catalogue products are matched by InChIKey; balanced ions are kept as one salt; duplicates are skipped. The reaction string itself is not stored.',
      'On save, shared write rules (used by both adapters) refuse unknown products, a product as its own input, and routes that would create a loop — each reported under the offending field.',
      'Where-used follows recorded routes through intermediates; every map node links to that product’s Synthesis tab.',
    ],
  },
  {
    id: 'product-edit',
    title: 'Edit, duplicate and delete a product',
    route: '/products/[slug]/edit · More menu',
    permission: 'product:update · product:create (duplicate) · product:delete',
    files: ['src/app/(app)/products/[slug]/edit/ProductEditForm.tsx', 'ProductActions.tsx', 'PATCH/DELETE /api/products/:id', 'POST /api/products/:id/duplicate'],
    diagram: [`flowchart TD
  A["Edit button"] --> B{"product:update?"}
  B -- no --> C["Redirect to profile"]
  B -- yes --> D["Single form, same schema as wizard"]
  D --> E["PATCH /api/products/id"]
  E --> F["Audit entry with field-level diff"]
  F --> G["Back to profile + toast"]
  H["More → Duplicate"] --> I["POST /duplicate → copy named '… (copy)'<br/>status Development"]
  I --> J["Open the copy"]
  K["More → Delete"] --> L["Confirm dialog"]
  L --> M["DELETE → soft delete (deletedAt)"]
  M --> N["Back to /products"]`],
    steps: [
      'The edit page redirects users without <code>product:update</code>; the API re-checks independently.',
      'Changes are diffed field by field and stored in the append-only audit log, visible on the product’s History tab and in Settings → Audit Logs.',
      'Duplicate creates “&lt;name&gt; (copy)” with status Development and the same classification, then opens it.',
      'Delete is soft: the record gets <code>deletedAt</code> and disappears from lists, search and where-used, while routes that referenced it show “Removed from catalogue”.',
    ],
  },
  {
    id: 'companies',
    title: 'Companies — list and profile',
    route: '/companies · /companies/[slug]?tab=…',
    permission: 'company:read',
    files: ['src/app/(app)/companies/page.tsx', 'CompaniesTable.tsx', 'src/app/(app)/companies/[slug]/page.tsx'],
    diagram: [`flowchart LR
  A["/companies"] --> B["Table · search · location filter · export"]
  B --> C["Open a company"]
  C --> D{"?tab="}
  D -- overview --> E["Facts · strength · coverage bar"]
  D -- equipment --> F["Capability cards, missing ones dashed"]
  D -- products --> G["Everything the site supplies"]
  D -- capabilities --> H["Coverage by group + matrix"]
  D -- analytics --> I["Portfolio by application, status, category"]`],
    steps: [
      'The list is a DataTable with search and a location filter. Companies have API and repository write paths but <b>no create/edit form</b> in the UI (a documented scope decision).',
      'The profile has five tabs held in <code>?tab=</code>. The Equipment tab shows capabilities the site lacks as dashed cards, because what a site cannot do matters to sourcing.',
    ],
  },
  {
    id: 'analytics',
    title: 'Analytics',
    route: '/analytics',
    permission: 'product:read',
    files: ['src/app/(app)/analytics/page.tsx', 'src/components/charts/*'],
    diagram: [`flowchart TD
  A["/analytics"] --> B["dashboard · equipmentCoverage · companies"]
  B --> C["6 KPI tiles"]
  B --> D["Catalogue growth · 12 months"]
  B --> E["3 rows × 3 charts<br/>portfolio · capability · panel"]
  E --> H["Value labels + table view on every chart"]`],
    steps: [
      'Charts are grouped in rows of similar list length so no card is stretched half-empty.',
      'Single-hue ranked bars for magnitudes, a stacked bar for status composition (not a donut — see the palette rules), never a dual axis.',
    ],
  },
  {
    id: 'reports',
    title: 'Reports and export',
    route: '/reports',
    permission: 'report:read · export: report:export',
    files: ['src/app/(app)/reports/ReportBuilder.tsx', 'src/lib/export.ts'],
    diagram: [`flowchart TD
  A["/reports"] --> B["Pick one of six reports"]
  B --> C["Product · Company · Commercial · Development ·<br/>Capability · Products Without a Supplier"]
  C --> D["Preview: first 12 rows, 6 columns"]
  D --> E{"Export"}
  E --> F["CSV"]
  E --> G["Excel (.xlsx, frozen header, autofilter)"]
  E --> H["PDF (branded header, page numbers,<br/>landscape past six columns)"]`],
    steps: [
      'Report definitions (rows, columns, accessors) live in <code>ReportBuilder.tsx</code>; the preview shows a slice, exports include every row and column.',
      'Exports are generated in the browser from the same rows, so what is exported matches what was previewed.',
      '“Products Without a Supplier” is the gap report a sourcing team acts on.',
    ],
  },
  {
    id: 'settings',
    title: 'Settings — preferences, users, roles, master data, audit',
    route: '/settings/*',
    permission: 'settings:read · audit: audit:read (Manager+)',
    files: ['src/app/(app)/settings/*', 'src/server/rbac.ts'],
    diagram: [`flowchart LR
  A["/settings"] --> B["Preferences · theme, density, tooltips"]
  A --> C["Users · read-only directory"]
  A --> D["Roles · matrix from ROLE_PERMISSIONS"]
  A --> E["Master data · usage counts"]
  A --> F{"audit:read?"}
  F -- yes --> G["Audit log · field diffs"]
  F -- no --> H["Redirect to /settings"]`],
    steps: [
      'Preferences are per device (<code>localStorage</code>) and applied immediately.',
      'The Roles matrix is generated from the same map the API enforces, so it cannot drift from reality.',
      'Users and Master Data are read-only lists in this version; usage counts show what could not be deleted.',
      'The Audit page redirects roles without <code>audit:read</code>; entries are never edited or deleted.',
    ],
  },
  {
    id: 'rbac',
    title: 'Roles, permissions and system states',
    route: 'Cross-cutting',
    permission: '—',
    files: ['src/server/rbac.ts', 'src/server/api.ts', 'src/app/(app)/error.tsx', 'src/app/(app)/not-found.tsx'],
    diagram: [`flowchart LR
  V["Viewer<br/>read products, companies,<br/>reports, settings"] --> AN["Analyst<br/>+ create/update products,<br/>update companies, export"]
  AN --> MG["Manager<br/>+ delete products, create/delete<br/>companies, read audit"]
  MG --> AD["Administrator<br/>+ manage settings and users"]
  X["Request"] --> Y{"API: requirePermission"}
  Y -- missing --> Z["403 envelope"]
  Y -- ok --> W{"Valid input?"}
  W -- no --> Q["422 with field paths"]
  W -- yes --> R["200 / 201"]`],
    steps: [
      'Three layers in order of authority: API route (<code>requirePermission</code>) → server page (<code>redirect</code>) → UI (<code>can</code> hides actions).',
      'All errors share one envelope: <code>{ error: { message, fields? } }</code>. Field paths such as <code>inputs.2.externalSmiles</code> map straight onto form fields.',
      'Loading uses skeletons per page; empty states differ for “no data” and “filtered out”; missing records return a real 404; errors show a retry boundary; destructive actions confirm first.',
    ],
  },
];
