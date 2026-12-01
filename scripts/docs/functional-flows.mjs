/* ════════════════════════════════════════════════════════════════════
   Content of "ASTRA — Functional Flows" (docs/ASTRA-Functional-Flows.pdf).

   What each module of ASTRA does, as a functional specification: what
   starts it, the information it takes, the rules it applies, the data it
   uses and what it produces. Neither code nor screen clicks belong here.

   Card types (append to a node): :::trigger :::input :::check :::process
   :::data :::exception :::output. Decisions can also be written {"…?"}.
   Edit here, then run `npm run docs:pdf`.
   ════════════════════════════════════════════════════════════════════ */

export const functionalFlows = [
  {
    id: 'access',
    title: 'Access control and roles',
    purpose: 'Only known, active employees use ASTRA, and each can do only what their role allows.',
    inputs: 'Work email and password; the role held by the account',
    outputs: 'A one-day session; every action allowed or refused by role',
    diagram: [`flowchart TD
  T["Request to use ASTRA"]:::trigger --> S{"Valid session?"}
  S -- Yes --> R
  S -- No --> I["Email and password"]:::input
  I --> C{"Account exists and is active?"}
  C -- No --> X1["Access refused with reason"]:::exception
  C -- Yes --> P["Start an 8-hour session;<br/>record the sign-in in the audit trail"]:::process
  P --> R{"Does the role allow this action?"}
  R -- No --> X2["Action hidden and refused"]:::exception
  R -- Yes --> O["Action performed"]:::output
  D["Role permissions:<br/>Viewer · Analyst · Manager · Administrator"]:::data --> R`],
    rules: [
      '<b>Viewer</b> reads products, companies, reports and settings. <b>Analyst</b> also creates and edits products, updates companies and exports. <b>Manager</b> also deletes products, creates and deletes companies, and reads the audit trail. <b>Administrator</b> also manages settings and users.',
      'Permissions are checked on every action, not only by hiding options.',
      'Deactivated accounts cannot sign in. Sessions expire after eight hours.',
      '<b>Current limitation:</b> passwords are not yet verified — any password of four or more characters is accepted for a known account.',
    ],
  },
  {
    id: 'quick-search',
    title: 'Global quick search',
    purpose: 'Find any product, company, application or location from anywhere in ASTRA.',
    inputs: 'A free-text term',
    outputs: 'Ranked matches grouped by type, each showing which field matched',
    diagram: [`flowchart TD
  T["Term typed (searched after a pause)"]:::trigger --> D["Products · companies ·<br/>applications · locations"]:::data
  D --> P2["Match name, CAS, synonym, formula, city, application;<br/>rank exact, then starts-with, then partial"]:::process
  P2 --> C{"Any matches?"}
  C -- No --> X["No results"]:::exception
  C -- Yes --> O["Grouped results with the matched field"]:::output`],
    rules: [
      'CAS numbers match with or without dashes.',
      'Each result states the field that matched (for example “matched CAS number”), so a synonym hit is not mysterious.',
      'Recent searches are kept on the user’s own device, not on the server.',
    ],
  },
  {
    id: 'dashboard',
    title: 'Portfolio dashboard',
    purpose: 'Give an at-a-glance picture of the catalogue, the supplier panel and recent change.',
    inputs: 'None — calculated from current data on every visit',
    outputs: 'Six KPIs, status mix, 12-month additions, ranked lists, latest products, recent activity',
    diagram: [`flowchart TD
  T["Dashboard opened"]:::trigger --> D["Products · companies · supply links ·<br/>audit trail"]:::data
  D --> P1["Count totals: products, commercial,<br/>development, companies, locations, applications"]:::process
  D --> P2["Group products by status,<br/>application and supplier city"]:::process
  D --> P3["Count additions per month,<br/>rolling 12 months"]:::process
  D --> P4["Latest products and latest changes"]:::process
  P1 --> O1["KPI tiles, each linked to its filtered list"]:::output
  P2 --> O2["Charts with table views"]:::output
  P3 --> O2
  P4 --> O3["Latest products · recent activity"]:::output`],
    rules: [
      'Figures are live — no scheduled refresh.',
      'Every KPI and chart bar leads to the list of records behind it.',
      'Every chart has an equivalent table, so values never depend on colour alone.',
    ],
  },
  {
    id: 'chemical-search',
    title: 'Chemical search',
    purpose: 'Find chemicals by any identifier and see who can supply them.',
    inputs: 'Search term; optional filters for status, application, category, location and supplier capability; sort order',
    outputs: 'Ranked product list with structure, CAS, formula, status and suppliers',
    diagram: [`flowchart TD
  T["Search requested:<br/>term + filters + sort"]:::trigger --> D["Catalogue, synonyms and suppliers'<br/>capabilities"]:::data
  D --> P2["Match name, synonym, CAS, formula,<br/>application, company; rank by quality"]:::process
  P2 --> C1{"Filters set?"}
  C1 -- Yes --> P3["Keep products meeting every filter;<br/>capability = at least one supplier has it"]:::process
  C1 -- No --> C2
  P3 --> C2{"Any products left?"}
  C2 -- No --> X["No match, with suggestions to broaden"]:::exception
  C2 -- Yes --> O["Ranked results with suppliers;<br/>matched text highlighted"]:::output`],
    rules: [
      'Matches name, synonyms and trade names, CAS (with or without dashes), molecular formula, application and supplier name.',
      'The supplier-capability filter keeps a product when <b>at least one</b> of its suppliers has that capability (for example flow chemistry).',
      'Sort options: best match, name, CAS number, most suppliers, recently added.',
      'The search, filters and sort are part of the page address, so any result set can be shared.',
    ],
  },
  {
    id: 'structure-search',
    title: 'Structure search',
    purpose: 'Answer chemistry questions directly: what contains this group, what looks like this, do we already have it.',
    inputs: 'A structure (drawn, pasted SMILES, or SMARTS pattern); the search mode; a similarity threshold',
    outputs: 'Matching products with depictions and a match measure',
    diagram: [`flowchart TD
  T["Structure search requested"]:::trigger --> I["Structure + mode"]:::input
  I --> C1{"Readable structure for this mode?"}
  C1 -- No --> X["Search refused with the reason"]:::exception
  C1 -- Yes --> D["Every product with a recorded structure"]:::data
  D --> M{"Mode"}
  M -- Substructure --> P1["Find products containing the fragment;<br/>mark matched atoms"]:::process
  M -- Similarity --> P2["Compare fingerprints;<br/>keep those at or above the threshold"]:::process
  M -- Exact --> P3["Compare structure identity;<br/>flag stereo-only differences"]:::process
  P1 --> O1["Highlighted matches + fragment coverage %"]:::output
  P2 --> O2["Matches ranked by % similarity"]:::output
  P3 --> O3["Exact match or same connectivity"]:::output`],
    rules: [
      'Query patterns (atom lists, “any” atoms or bonds) are allowed only in substructure mode.',
      'Similarity defaults to 50% and is adjustable.',
      'Exact mode distinguishes stereoisomers (“same connectivity”) from true identity.',
      'Products without a recorded structure cannot match; the result states how many were excluded.',
      'A malformed or excessively large structure is refused with a reason; it never fails the service.',
    ],
  },
  {
    id: 'structure-capture',
    title: 'Structure capture and analysis',
    purpose: 'Get an accurate structure into ASTRA from a drawing, a name or a file, and describe it.',
    inputs: 'A drawing; or a catalogue name, synonym or CAS number; or a structure file (ChemDraw CDXML/CDX, MOL, SDF, SMILES, InChI)',
    outputs: 'A validated structure in standard form, with calculated properties',
    diagram: [`flowchart TD
  T["Structure needed"]:::trigger --> C1{"Source"}
  C1 -- Drawing --> P1["Read the drawing"]:::process
  C1 -- "Name or CAS" --> D["Catalogue names, synonyms, CAS"]:::data
  D --> C2{"Exactly one match?"}
  C2 -- No --> X1["Close matches offered,<br/>or 'not found'"]:::exception
  C2 -- Yes --> P1
  C1 -- File --> C3{"Readable file?"}
  C3 -- No --> X2["File refused with supported formats"]:::exception
  C3 -- Yes --> P1
  P1 --> P2["Calculate formula, weight, exact mass,<br/>cLogP, polar surface area, elemental analysis"]:::process
  P2 --> C4{"Valid single molecule for its purpose?"}
  C4 -- No --> X3["Refused with the reason;<br/>drawing kept for correction"]:::exception
  C4 -- Yes --> O["Structure stored in standard form"]:::output`],
    rules: [
      'Reactions are refused wherever a single molecule is expected.',
      'Query features are accepted only for substructure search, never for a stored product.',
      'An unchanged structure is returned exactly as it was, so opening and closing the editor never alters stored data.',
      'Calculated properties are advisory estimates and never block saving.',
      'Names outside the catalogue are resolved only if the external name service is switched on (off by default, because it sends the name outside the company).',
    ],
  },
  {
    id: 'catalogue',
    title: 'Product catalogue maintenance',
    purpose: 'Keep the catalogue accurate in bulk and get data out in the shape it is viewed.',
    inputs: 'Selected products; new status, application or category; export format',
    outputs: 'Updated or retired products; CSV or Excel files',
    diagram: [`flowchart TD
  T["Catalogue change requested"]:::trigger --> C1{"Change type"}
  C1 -- "Bulk update" --> C2{"Analyst or above?"}
  C2 -- No --> X["Refused"]:::exception
  C2 -- Yes --> P1["Apply status, application or<br/>category to every selected product"]:::process
  C1 -- Retire --> C3{"Manager or above?"}
  C3 -- No --> X
  C3 -- Yes --> P2["Mark products deleted<br/>(kept, hidden everywhere)"]:::process
  C1 -- Export --> P3["Write the rows and columns<br/>currently shown"]:::process
  P1 --> A["Audit entry per product"]:::data
  P2 --> A
  A --> O1["Catalogue updated"]:::output
  P3 --> O2["CSV or Excel file"]:::output`],
    rules: [
      'Deletion is soft: records are hidden from lists, search and where-used, never destroyed.',
      'Synthesis routes that used a retired product show it as “Removed from catalogue”.',
      'Exports contain exactly the rows and columns being viewed; Excel files have a frozen header and filters.',
    ],
  },
  {
    id: 'import',
    title: 'Bulk product import',
    purpose: 'Add many products from a spreadsheet without letting bad rows in.',
    inputs: 'CSV file: name, CAS, formula, SMILES, application, category, status, description',
    outputs: 'Valid rows created; invalid rows reported with reasons',
    diagram: [`flowchart TD
  T["CSV supplied"]:::trigger --> P1["Read every row"]:::process
  P1 --> D["Applications, categories, statuses"]:::data
  D --> C{"Row valid?<br/>name, CAS check digit,<br/>known application, category, status"}
  C -- No --> X["Row marked invalid with the reason"]:::exception
  C -- Yes --> P2["Row marked ready"]:::process
  X --> P3["Preview of every row"]:::process
  P2 --> P3
  P3 --> P4["Create the ready rows only"]:::process
  P4 --> O["Products added; audit entries"]:::output`],
    rules: [
      'Every row is validated and previewed before anything is written; the preview cannot be skipped.',
      'CAS numbers must pass the check-digit test.',
      'Application, category and status must match the reference lists.',
      'Only CSV is accepted for import (Excel can save as CSV).',
    ],
  },
  {
    id: 'product-create',
    title: 'Product registration',
    purpose: 'Register a new chemical with its identity, classification and suppliers.',
    inputs: 'Name, CAS, structure (optional), formula, weight, status, application, category, synonyms, description; supplier links with product codes',
    outputs: 'A new catalogue product with its supplier mapping',
    diagram: [`flowchart TD
  T["New product submitted:<br/>identity and classification"]:::trigger --> C1{"Required fields present and valid?<br/>CAS check digit"}
  C1 -- No --> X1["Field-level errors"]:::exception
  C1 -- Yes --> C2{"Structure given?"}
  C2 -- Yes --> P1["Standardise the structure;<br/>derive identity key, formula, weight"]:::process
  P1 --> C3{"Structure valid?"}
  C3 -- No --> X1
  C3 -- Yes --> I2
  C2 -- No --> I2["Supplier links:<br/>company + product codes"]:::input
  I2 --> P2["Create the product and its links;<br/>record the audit entry"]:::process
  P2 --> O["Product available in catalogue and search"]:::output`],
    rules: [
      'Required: name (2–180 characters), CAS number, status, application and category.',
      'CAS numbers are checksum-validated, not only pattern-matched.',
      'A structure is optional; when given it is stored in a standard form, so the same molecule is always recorded the same way.',
      'If the structure’s formula or weight differs from what was entered, the structure’s values are offered.',
      'Each supplier link needs at least one product code; up to 40 suppliers and 12 synonyms per product.',
      'An unfinished registration is kept as a draft on the user’s device.',
      '<b>Not enforced:</b> duplicate CAS numbers are not blocked.',
    ],
  },
  {
    id: 'product-record',
    title: 'Product record and calculated properties',
    purpose: 'Present everything known about a product in one place.',
    inputs: 'A product',
    outputs: 'Identity, structure and properties, suppliers and capabilities, synthesis, documents, change history, supplier analytics',
    diagram: [`flowchart TD
  T["Product requested"]:::trigger --> C{"Product exists and is active?"}
  C -- No --> X["Not found"]:::exception
  C -- Yes --> D["Product · suppliers · routes ·<br/>documents · audit trail"]:::data
  D --> P1["Calculate properties from the structure"]:::process
  D --> P2["Join suppliers with staffing<br/>and 11 capabilities"]:::process
  D --> P3["Collect routes, uses and history"]:::process
  P1 --> O1["Overview: identity, structure,<br/>properties; structure export"]:::output
  P2 --> O2["Supplier matrix and analytics"]:::output
  P3 --> O3["Synthesis, documents, history"]:::output`],
    rules: [
      'Calculated properties: exact mass, cLogP, polar surface area, hydrogen-bond donors and acceptors, rotatable bonds, rings, heavy atoms, stereocentres and elemental analysis — labelled as estimates.',
      'The structure can be exported as SMILES, MOL (opens in ChemDraw), SVG or PNG.',
      'Documents are held as records only; files cannot yet be downloaded.',
    ],
  },
  {
    id: 'change-control',
    title: 'Product change control',
    purpose: 'Change, copy or retire a product with a complete record of what changed.',
    inputs: 'The product; the changes, or a copy or delete request',
    outputs: 'Updated, copied or retired product; field-level audit entry',
    diagram: [`flowchart TD
  T["Change requested"]:::trigger --> C1{"Change type"}
  C1 -- Edit --> C2{"Analyst or above?"}
  C2 -- No --> X["Refused"]:::exception
  C2 -- Yes --> P1["Validate and apply the changes"]:::process
  C1 -- Copy --> P2["New product '… (copy)',<br/>status Development"]:::process
  C1 -- Retire --> C3{"Manager or above, and confirmed?"}
  C3 -- No --> X
  C3 -- Yes --> P3["Mark deleted"]:::process
  P1 --> A["Audit: field, old value, new value,<br/>who, when"]:::data
  P2 --> A
  P3 --> A
  A --> O["Change visible in history and audit log"]:::output`],
    rules: [
      'Edits apply the same validation as registration.',
      'Every change records the field, its old and new value, the person and the time; audit entries cannot be edited or removed.',
      'Copies start in Development so they are not mistaken for a released product.',
    ],
  },
  {
    id: 'synthesis',
    title: 'Synthesis routes and supply risk',
    purpose: 'Record how products are made and expose where supply depends on a single source.',
    inputs: 'Routes: name, preferred flag, review status, inputs (catalogue product or outside substance) with role and quantity',
    outputs: 'Route schemes, supply-risk warnings, synthesis map, where-used list',
    diagram: [`flowchart TD
  T["Route saved"]:::trigger --> C1{"Every catalogue input exists<br/>and is not the product itself?"}
  C1 -- No --> X1["Refused at that input"]:::exception
  C1 -- Yes --> C2{"Would the route create a loop?"}
  C2 -- Yes --> X1
  C2 -- No --> P1["Store the route, 'awaiting review'"]:::process
  P1 --> D["All routes · supplier counts"]:::data
  D --> P2["Check the preferred route's inputs<br/>for one or no supplier"]:::process
  P2 --> C3{"Single or no source?"}
  C3 -- Yes --> O1["Supply-risk warning"]:::output
  C3 -- No --> O2["Route covered"]:::output
  D --> P3["Trace products made from this one,<br/>through intermediates"]:::process
  P3 --> O3["Where-used list and synthesis map"]:::output`],
    rules: [
      'Input roles: building block, reagent, catalyst, solvent.',
      'Supply for catalogue inputs comes from the suppliers already mapped: none, single source, or covered (two or more). Outside substances are not tracked.',
      'A product cannot be an input to its own route, and a route that would make a loop is refused, naming the input.',
      'At most one preferred route per product. New routes are “awaiting chemist review” until a chemist marks them reviewed.',
      'The map shows up to three steps upstream and downstream; where-used follows chains of any length.',
    ],
  },
  {
    id: 'reaction-capture',
    title: 'Reaction capture',
    purpose: 'Turn a drawn reaction into route inputs, recognising catalogue products automatically.',
    inputs: 'A drawn reaction: reactants, reagents over the arrow, product',
    outputs: 'Route inputs with roles; catalogue products linked',
    diagram: [`flowchart TD
  T["Reaction drawn"]:::trigger --> C1{"Contains a reaction arrow and<br/>specific structures?"}
  C1 -- No --> X["Refused with the reason"]:::exception
  C1 -- Yes --> P1["Split into reactants, reagents, products;<br/>keep salts as one substance"]:::process
  P1 --> D["Catalogue structure identities"]:::data
  D --> P2["Match each substance to the catalogue;<br/>reactants → building blocks, reagents → reagents"]:::process
  P2 --> C2{"Drawn product matches the route's product?"}
  C2 -- No --> O2["Warning to check the product"]:::output
  C2 -- Yes --> O1["Inputs added; already-listed ones skipped"]:::output
  O2 --> O1`],
    rules: [
      'The reaction itself is not stored; the route remains a list of inputs, from which the scheme is drawn.',
      'Matched catalogue products become linked inputs; others become outside substances to be named.',
      'Charged fragments that balance (for example sodium hydroxide) are kept together as one input.',
    ],
  },
  {
    id: 'suppliers',
    title: 'Supplier capability assessment',
    purpose: 'Judge what each manufacturing site can do and what it already supplies.',
    inputs: 'A company',
    outputs: 'Profile, capability coverage, equipment present and absent, products supplied, analytics',
    diagram: [`flowchart TD
  T["Company requested"]:::trigger --> D["Company · equipment ·<br/>supply links"]:::data
  D --> P1["Count capabilities present out of 15"]:::process
  D --> P2["Group equipment by stage:<br/>reaction, isolation, analytical, scale-up, infrastructure"]:::process
  D --> P3["List products supplied"]:::process
  P1 --> O1["Coverage, e.g. 10 of 15"]:::output
  P2 --> O2["Equipment present and absent"]:::output
  P3 --> O3["Products and portfolio analytics"]:::output`],
    rules: [
      'Missing capabilities are shown as clearly as present ones, because what a site cannot do matters for sourcing.',
      'Companies can be maintained through the system interface but not yet edited on screen.',
    ],
  },
  {
    id: 'analytics',
    title: 'Portfolio analytics',
    purpose: 'Show the shape of the portfolio and the depth of the supplier panel.',
    inputs: 'None — calculated from current data',
    outputs: 'Totals, 12-month growth and nine charts',
    diagram: [`flowchart TD
  T["Analytics opened"]:::trigger --> D["Products · companies · equipment"]:::data
  D --> P1["Portfolio: by application,<br/>status, category"]:::process
  D --> P2["Footprint: companies by location<br/>and founding decade"]:::process
  D --> P3["Capability: equipment coverage,<br/>chemists and PhDs per company"]:::process
  P1 --> O["Charts with value labels<br/>and table views"]:::output
  P2 --> O
  P3 --> O`],
    rules: ['Charts use a colour palette checked for colour-blind readers, and each has a table view.'],
  },
  {
    id: 'reports',
    title: 'Reporting',
    purpose: 'Produce standard lists for sharing outside ASTRA.',
    inputs: 'Report choice; output format',
    outputs: 'CSV, Excel or PDF file',
    diagram: [`flowchart TD
  T["Report requested"]:::trigger --> I["One of six reports"]:::input
  I --> P1["Select rows and columns:<br/>Product · Company · Commercial · Development ·<br/>Capability · Products Without a Supplier"]:::process
  P1 --> P2["Preview first rows"]:::process
  P2 --> C{"Export allowed for the role?"}
  C -- No --> X["Preview only"]:::exception
  C -- Yes --> O["CSV, Excel (filters, frozen header)<br/>or PDF (header, page numbers)"]:::output`],
    rules: [
      'Exports include every row and column, not just the preview.',
      '“Products Without a Supplier” is the gap report: catalogue entries with no supplier mapped.',
      'PDF switches to landscape for reports wider than six columns.',
    ],
  },
  {
    id: 'audit',
    title: 'Audit trail and reference data',
    purpose: 'Keep a permanent record of change and the reference lists everything depends on.',
    inputs: 'Every data change; reference lists',
    outputs: 'Append-only audit log; reference lists with usage counts',
    diagram: [`flowchart TD
  T["Any data change"]:::trigger --> P1["Record action, record, field changes,<br/>person and time"]:::process
  P1 --> D["Audit log (append-only)"]:::data
  D --> C{"Manager or above?"}
  C -- No --> X["Log not visible"]:::exception
  C -- Yes --> O1["Full log with before and after values"]:::output
  R["Reference lists: applications, locations,<br/>statuses, categories, equipment"]:::data --> P2["Count records using each entry"]:::process
  P2 --> O2["Usage counts shown"]:::output`],
    rules: [
      'Audit entries are never edited or deleted.',
      'Sign-ins, creates, edits, deletes, route changes and exports are recorded.',
      'Reference entries in use show their usage count, making clear they cannot be removed.',
    ],
  },
];
