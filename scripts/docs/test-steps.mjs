/* ════════════════════════════════════════════════════════════════════
   Content of "ASTRA — Steps to Reproduce" (docs/ASTRA-Test-Steps.pdf).

   One group per page or functionality, each a list of test cases a
   tester can follow by hand against `npm run dev` on the seeded corpus.
   Data named here (Vanillin, Chlorpyrifos, DSK InnoSciences…) exists in
   the seed. Edit here, then run `npm run docs:pdf`.
   ════════════════════════════════════════════════════════════════════ */

export const accounts = [
  ['Ananya Iyer', 'ananya.iyer@acmechem.example.com', 'Administrator'],
  ['Rahul Menon', 'rahul.menon@acmechem.example.com', 'Manager'],
  ['Priya Sharma', 'priya.sharma@acmechem.example.com', 'Analyst'],
  ['Arjun Nair', 'arjun.nair@acmechem.example.com', 'Viewer'],
  ['Meera Raghavan', 'meera.raghavan@acmechem.example.com', 'Viewer (deactivated)'],
];

export const testGroups = [
  {
    id: 'auth',
    title: 'Sign in and session',
    cases: [
      {
        id: 'AUTH-01', title: 'Signed-out visitor is sent to sign in', role: 'None',
        steps: ['Clear cookies for the site.', 'Open <code>/products/vanillin</code>.'],
        expected: ['Browser lands on <code>/sign-in?from=%2Fproducts%2Fvanillin</code>.'],
      },
      {
        id: 'AUTH-02', title: 'Sign in returns to the requested page', role: 'Administrator',
        steps: ['Continue from AUTH-01.', 'Click “Ananya Iyer” in the demo accounts list.', 'Leave the password as filled (any 4+ characters) and click <b>Sign in</b>.'],
        expected: ['Vanillin’s product page opens.', 'Dashboard → Recent activity shows “Ananya Iyer signed in”.'],
      },
      {
        id: 'AUTH-03', title: 'Unknown email is refused', role: 'None',
        steps: ['On <code>/sign-in</code> enter <code>nobody@example.com</code> and any password.', 'Click <b>Sign in</b>.'],
        expected: ['Error: “No account matches that email address.” The page does not change.'],
      },
      {
        id: 'AUTH-04', title: 'Deactivated account is refused', role: 'None',
        steps: ['Enter <code>meera.raghavan@acmechem.example.com</code> and any password.', 'Click <b>Sign in</b>.'],
        expected: ['Error: “This account has been deactivated. Contact an administrator.”'],
      },
      {
        id: 'AUTH-05', title: 'API without a session', role: 'None',
        steps: ['Signed out, open <code>/api/products</code> in the browser.'],
        expected: ['HTTP 401 with <code>{"error":{"message":"Authentication required"}}</code>.'],
      },
      {
        id: 'AUTH-06', title: 'Sign out', role: 'Any',
        steps: ['Click the avatar in the top-right.', 'Choose <b>Sign out</b>.', 'Press the browser Back button.'],
        expected: ['Sign-in page is shown; going back does not show app data.'],
      },
    ],
  },
  {
    id: 'shell',
    title: 'Navigation, command palette and theme',
    cases: [
      {
        id: 'NAV-01', title: 'Command palette finds a product by CAS', role: 'Any',
        steps: ['Press <kbd>⌘K</kbd> (macOS) or <kbd>Ctrl K</kbd>.', 'Type <code>121335</code> (CAS without hyphens).', 'Press <kbd>↵</kbd>.'],
        expected: ['Vanillin is the first hit with a “matched CAS number” hint.', 'Enter opens <code>/products/vanillin</code>.'],
      },
      {
        id: 'NAV-02', title: 'Slash key opens the palette', role: 'Any',
        steps: ['Click on an empty part of the page (not a text field).', 'Press <kbd>/</kbd>, then <kbd>Esc</kbd>.'],
        expected: ['Palette opens on <kbd>/</kbd> and closes on <kbd>Esc</kbd>.'],
      },
      {
        id: 'NAV-03', title: 'Theme persists', role: 'Any',
        steps: ['Click the sun/moon icon in the topbar.', 'Reload the page.'],
        expected: ['Theme switches immediately and stays switched after reload with no flash of the other theme.'],
      },
      {
        id: 'NAV-04', title: 'Mobile navigation', role: 'Any',
        steps: ['Resize the window below 900 px wide.', 'Click the menu icon in the topbar.', 'Click outside the drawer.'],
        expected: ['Sidebar slides in as a drawer over a dimmed page and closes on the outside click.'],
      },
    ],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    cases: [
      {
        id: 'DASH-01', title: 'KPIs and charts load', role: 'Any',
        steps: ['Open <code>/dashboard</code>.'],
        expected: ['Six KPI tiles in one row: Products 50, Commercial 41, Development 5, Companies 22, Locations 10, Applications 10.', 'Products by Status, Additions over time, and three ranked lists render with values.', 'Latest products show a molecule drawing per row.'],
      },
      {
        id: 'DASH-02', title: 'KPI tile links to a filtered list', role: 'Any',
        steps: ['Click the <b>Commercial</b> tile.'],
        expected: ['<code>/products?status=Commercial</code> opens showing 41 products.'],
      },
      {
        id: 'DASH-03', title: 'Chart table view', role: 'Any',
        steps: ['On any chart card click the table icon in its header.'],
        expected: ['The chart is replaced by a table of the same values; clicking again restores the chart.'],
      },
      {
        id: 'DASH-04', title: 'Hero search', role: 'Any',
        steps: ['Type <code>imidazole</code> in the dashboard search box and press <b>Search</b>.'],
        expected: ['<code>/search?q=imidazole</code> opens with Imidazole and 2-Methylimidazole.'],
      },
    ],
  },
  {
    id: 'search',
    title: 'Search Chemicals — text',
    cases: [
      {
        id: 'SRCH-01', title: 'Search by name with highlighting', role: 'Any',
        steps: ['Open <code>/search</code>, type <code>imidazole</code>.', 'Switch to <b>List</b> view.'],
        expected: ['2 results: Imidazole and 2-Methylimidazole, with “imidazole” highlighted.', 'Each card shows a structure thumbnail and the formula with subscripts (C₃H₄N₂).', 'URL contains <code>q=imidazole&view=list</code>.'],
      },
      {
        id: 'SRCH-02', title: 'Search by synonym', role: 'Any',
        steps: ['Search for <code>Glyoxaline</code>.'],
        expected: ['Imidazole is returned (Glyoxaline is its synonym).'],
      },
      {
        id: 'SRCH-03', title: 'Capability facet', role: 'Any',
        steps: ['Clear the query, click <b>Filters</b>.', 'Under supplier capability choose <b>Flow Chemistry</b>.'],
        expected: ['Only products with at least one supplier that has flow chemistry remain; the Filters button shows a count.'],
      },
      {
        id: 'SRCH-04', title: 'Filtered-out empty state', role: 'Any',
        steps: ['Search <code>zzzz</code>.'],
        expected: ['“No chemicals match this search” with tips and a <b>Clear search</b> button (not an error page).'],
      },
      {
        id: 'SRCH-05', title: 'Shareable URL', role: 'Any',
        steps: ['Copy the URL from SRCH-01 into a new tab.'],
        expected: ['Same query, same list view, same results.'],
      },
    ],
  },
  {
    id: 'structure-search',
    title: 'Search Chemicals — structure',
    cases: [
      {
        id: 'SSRCH-01', title: 'Substructure with highlighting', role: 'Any',
        steps: ['Open <code>/search</code>, choose the <b>Substructure</b> tab.', 'Click the <b>Pyridine</b> example chip.'],
        expected: ['4 results with large drawings, the pyridine ring highlighted and “Fragment covers N%”.'],
      },
      {
        id: 'SSRCH-02', title: 'Similarity threshold', role: 'Any',
        steps: ['Choose <b>Similarity</b>, enter <code>COc1cc(C=O)ccc1O</code> (vanillin).', 'Raise the minimum similarity.'],
        expected: ['Vanillin is first at “100% similar”; fewer results remain as the threshold rises; URL holds <code>threshold</code>.'],
      },
      {
        id: 'SSRCH-03', title: 'Exact structure', role: 'Any',
        steps: ['Choose <b>Exact structure</b>, enter <code>c1c[nH]cn1</code>.'],
        expected: ['Imidazole is returned as “Exact match”.'],
      },
      {
        id: 'SSRCH-04', title: 'SMARTS outside substructure', role: 'Any',
        steps: ['In <b>Exact structure</b> enter <code>[C,N]1CCCCC1</code>.'],
        expected: ['In-page message: “Not a valid SMILES string. SMARTS patterns work in substructure search only.”'],
      },
    ],
  },
  {
    id: 'editor',
    title: 'Structure editor',
    cases: [
      {
        id: 'EDIT-01', title: 'Open and draw', role: 'Any',
        steps: ['On <code>/search</code> (Substructure) click <b>Draw</b>.', 'Wait for the editor to load, click the benzene template, click the canvas.'],
        expected: ['Editor opens in a dialog; the analysis strip shows C₆H₆, 78.11, exact mass 78.0470.'],
      },
      {
        id: 'EDIT-02', title: 'Find a structure by name', role: 'Any',
        steps: ['In the editor type <code>Vanillin</code> in “Name or CAS number”, click <b>Draw it</b>.'],
        expected: ['Vanillin appears on the canvas; footer says “Drew Vanillin from the catalogue.”; strip shows C₈H₈O₃ and 152.15.'],
      },
      {
        id: 'EDIT-03', title: 'Find by CAS and by partial name', role: 'Any',
        steps: ['Type <code>288-32-4</code>, click <b>Draw it</b>.', 'Type <code>imid</code>, click <b>Draw it</b>, then click the <b>Imidazole</b> chip.'],
        expected: ['CAS draws Imidazole.', 'Partial name shows “No exact match — did you mean:” with Imidazole and 2-Methylimidazole; the chip draws Imidazole.'],
      },
      {
        id: 'EDIT-04', title: 'Name not found', role: 'Any',
        steps: ['Type <code>zzzqqq</code>, click <b>Draw it</b>.'],
        expected: ['Message says it isn’t in the catalogue and that outside names aren’t looked up in this deployment.'],
      },
      {
        id: 'EDIT-05', title: 'Open a structure file', role: 'Any',
        steps: ['Download vanillin’s MOL from its product page (see PROD-04).', 'In the editor click <b>Open file</b> and choose it — or drag the file onto the dialog.'],
        expected: ['Vanillin loads; footer says “Opened “vanillin.mol”.”; Undo removes it.'],
      },
      {
        id: 'EDIT-06', title: 'Unreadable file', role: 'Any',
        steps: ['Create a text file <code>junk.mol</code> containing “hello”.', 'Open it in the editor.'],
        expected: ['Red message that the file didn’t change the canvas and the supported formats; the drawing is unchanged.'],
      },
      {
        id: 'EDIT-07', title: 'Use structure', role: 'Any',
        steps: ['With vanillin drawn click <b>Use structure</b>.'],
        expected: ['Dialog closes; the search box holds canonical SMILES and the search runs.'],
      },
      {
        id: 'EDIT-08', title: 'Discard confirmation', role: 'Any',
        steps: ['Reopen the editor, add an atom, press <kbd>Esc</kbd>.', 'Click <b>Keep editing</b>, then <kbd>Esc</kbd> again and <b>Discard</b>.'],
        expected: ['“Discard your drawing?” appears; Keep editing returns to the canvas; Discard closes and leaves the search box unchanged.'],
      },
      {
        id: 'EDIT-09', title: 'Reactions refused where a molecule is wanted', role: 'Analyst',
        steps: ['In <code>/products/new</code> click <b>Draw structure</b>.', 'Check the left toolbar for the arrow and “+” tools.'],
        expected: ['The reaction arrow and “+” tools are not shown in molecule mode.'],
      },
    ],
  },
  {
    id: 'products',
    title: 'Products list, bulk actions, import and export',
    cases: [
      {
        id: 'LIST-01', title: 'Sort, filter and columns', role: 'Any',
        steps: ['Open <code>/products</code>.', 'Click the <b>CAS Number</b> header.', 'Choose status <b>Development</b>.', 'Open <b>Columns</b> and enable <b>Formula</b>.'],
        expected: ['Rows sort by CAS; 5 Development products remain; Formula column appears with subscripts.'],
      },
      {
        id: 'LIST-02', title: 'Viewer sees no write actions', role: 'Viewer',
        steps: ['Sign in as Arjun Nair, open <code>/products</code>.'],
        expected: ['No row checkboxes, no Import, no Add Product, no Bulk edit or Delete.'],
      },
      {
        id: 'LIST-03', title: 'Bulk edit', role: 'Analyst',
        steps: ['Select two rows.', 'Click <b>Bulk edit</b>, set Status to <b>Pilot</b>, apply.'],
        expected: ['Toast confirms; both rows show Pilot; each product’s History tab lists the change.'],
      },
      {
        id: 'LIST-04', title: 'Bulk delete is Manager+', role: 'Analyst, then Manager',
        steps: ['As Priya Sharma select rows — note there is no Delete.', 'As Rahul Menon select one row, click <b>Delete</b>, confirm.'],
        expected: ['Analyst cannot delete; Manager deletes after confirmation and the row disappears from list and search.'],
      },
      {
        id: 'LIST-05', title: 'Export mirrors the screen', role: 'Analyst',
        steps: ['Filter to Development, hide a column.', 'Export → Excel.'],
        expected: ['The .xlsx holds only the 5 filtered rows and only visible columns, with a frozen header and autofilter.'],
      },
      {
        id: 'LIST-06', title: 'CSV import with validation', role: 'Analyst',
        steps: ['Click <b>Import</b>, download the template.', 'Add one valid row and one row with CAS <code>501-53-2</code>.', 'Upload it.'],
        expected: ['Preview marks the bad row: “"501-53-2" is not a valid CAS number”; only the valid row is imported.'],
      },
    ],
  },
  {
    id: 'wizard',
    title: 'Add product wizard',
    cases: [
      {
        id: 'NEW-01', title: 'Viewer is redirected', role: 'Viewer',
        steps: ['As Arjun Nair open <code>/products/new</code>.'],
        expected: ['Redirected to <code>/products</code>.'],
      },
      {
        id: 'NEW-02', title: 'Step validation', role: 'Analyst',
        steps: ['Open <code>/products/new</code>, click <b>Next</b> with the form empty.'],
        expected: ['Required-field errors show; the wizard stays on step 1.'],
      },
      {
        id: 'NEW-03', title: 'Live structure preview', role: 'Analyst',
        steps: ['Enter name “Test Phenol”, CAS <code>108-95-2</code>.', 'Paste SMILES <code>Oc1ccccc1</code> into the structure field (or click <b>Draw structure</b> and draw it).'],
        expected: ['Drawing, formula C₆H₆O and weight 94.11 appear beside the field; a button offers to use them.'],
      },
      {
        id: 'NEW-04', title: 'Draft autosave', role: 'Analyst',
        steps: ['Fill a few fields, reload the page.'],
        expected: ['A toast says the draft was restored and the fields are filled.'],
      },
      {
        id: 'NEW-05', title: 'Create', role: 'Analyst',
        steps: ['Complete step 1, attach one company in step 2, review in step 3, click <b>Create product</b>.'],
        expected: ['The new product page opens; it appears in <code>/products</code> and search; the draft is cleared.'],
      },
    ],
  },
  {
    id: 'detail',
    title: 'Product profile, edit, duplicate, delete',
    cases: [
      {
        id: 'PROD-01', title: 'Tabs are linkable', role: 'Any',
        steps: ['Open <code>/products/imidazole?tab=companies</code>.'],
        expected: ['The Companies tab opens directly with the 21-column supplier table.'],
      },
      {
        id: 'PROD-02', title: 'Missing product is a real 404', role: 'Any',
        steps: ['Open <code>/products/does-not-exist</code>.'],
        expected: ['In-shell “not found” page; the HTTP status is 404 (check DevTools → Network).'],
      },
      {
        id: 'PROD-03', title: 'Calculated properties', role: 'Any',
        steps: ['Open <code>/products/vanillin</code>.'],
        expected: ['“Calculated properties” shows exact mass 152.0473, cLogP 1.21, TPSA 46.5 Å², H-bond 1 / 3, elemental C 63.15% H 5.30% O 31.55%.'],
      },
      {
        id: 'PROD-04', title: 'Structure export', role: 'Any',
        steps: ['Under the structure click <b>Copy SMILES</b>, then <b>MOL</b>, <b>SVG</b> and <b>PNG</b>.'],
        expected: ['“Copied” confirms the clipboard; vanillin.mol, vanillin.svg and vanillin.png download; SVG/PNG are black on white.'],
      },
      {
        id: 'PROD-05', title: 'Edit with audit diff', role: 'Analyst',
        steps: ['Click <b>Edit</b>, change the description, save.', 'Open the <b>History</b> tab.'],
        expected: ['Toast confirms; History shows the description change with before and after values.'],
      },
      {
        id: 'PROD-06', title: 'Duplicate', role: 'Analyst',
        steps: ['More (⋯) → <b>Duplicate</b>.'],
        expected: ['A new product “Vanillin (copy)” with status Development opens.'],
      },
      {
        id: 'PROD-07', title: 'Delete', role: 'Manager',
        steps: ['On the copy from PROD-06: More → <b>Delete product</b> → confirm.'],
        expected: ['Returned to <code>/products</code>; the copy is gone from the list and search.'],
      },
    ],
  },
  {
    id: 'synthesis',
    title: 'Synthesis tab and route editor',
    cases: [
      {
        id: 'SYN-01', title: 'Map, scheme and inputs', role: 'Any',
        steps: ['Open <code>/products/chlorpyrifos?tab=synthesis</code>.'],
        expected: ['Synthesis map shows three inputs feeding Chlorpyrifos.', 'The route card shows the scheme: 3,5,6-Trichloro-2-pyridinol + O,O-Diethyl phosphorochloridothioate → (Sodium hydroxide) → Chlorpyrifos.', 'Inputs table lists the same three with roles and supply.'],
      },
      {
        id: 'SYN-02', title: 'Where-used', role: 'Any',
        steps: ['Open <code>/products/3-5-6-trichloro-2-pyridinol?tab=synthesis</code> (or click the pyridinol in the map).'],
        expected: ['“Used in” lists Chlorpyrifos as a direct input.'],
      },
      {
        id: 'SYN-03', title: 'Viewer cannot edit routes', role: 'Viewer',
        steps: ['As Arjun Nair open the Chlorpyrifos Synthesis tab.'],
        expected: ['No Add route, edit or delete buttons.'],
      },
      {
        id: 'SYN-04', title: 'Draw a reaction into a route', role: 'Analyst',
        steps: ['On a product without routes (e.g. Imidazole) click <b>Add route</b>, name it.', 'Click <b>Draw reaction</b>.', 'Draw two reactants, an arrow from the left toolbar, a reagent above it and a product on the right — or open a reaction file.', 'Click <b>Use reaction</b>.'],
        expected: ['Arrow and “+” tools are visible in this mode.', 'Inputs are added: left of the arrow as Building block, above it as Reagent; catalogue products are matched; external rows ask for a name.', 'A toast reports how many inputs were added.'],
      },
      {
        id: 'SYN-05', title: 'Reaction without an arrow', role: 'Analyst',
        steps: ['In Draw reaction, draw a single molecule only, click <b>Use reaction</b>.'],
        expected: ['Message: there is no reaction arrow yet; the dialog stays open.'],
      },
      {
        id: 'SYN-06', title: 'Loop is refused', role: 'Analyst',
        steps: ['Edit the route of <b>3,5,6-Trichloro-2-pyridinol</b> (add one if none) and add <b>Chlorpyrifos</b> as a catalogue input.', 'Save.'],
        expected: ['Error under that input: Chlorpyrifos is already made from this product, so the route would create a loop.'],
      },
      {
        id: 'SYN-07', title: 'Save a route', role: 'Analyst',
        steps: ['Complete SYN-04: name each external input, save.'],
        expected: ['Route card appears with “Awaiting chemist review” and a reaction scheme built from the inputs.'],
      },
    ],
  },
  {
    id: 'companies',
    title: 'Companies',
    cases: [
      {
        id: 'COMP-01', title: 'List and filter', role: 'Any',
        steps: ['Open <code>/companies</code>, filter location <b>Hosur</b>.'],
        expected: ['Only companies in Hosur remain.'],
      },
      {
        id: 'COMP-02', title: 'Profile tabs', role: 'Any',
        steps: ['Open <code>/companies/dsk-innosciences</code>; visit each tab.'],
        expected: ['Overview shows 10/15 capabilities; Equipment shows unavailable capabilities as dashed cards; Products lists 11 products.'],
      },
    ],
  },
  {
    id: 'insight',
    title: 'Analytics and reports',
    cases: [
      {
        id: 'ANA-01', title: 'Analytics renders', role: 'Any',
        steps: ['Open <code>/analytics</code>.'],
        expected: ['Six KPI tiles, the growth line chart and nine charts in three rows of three, each with a table toggle.'],
      },
      {
        id: 'REP-01', title: 'Preview and export a report', role: 'Analyst',
        steps: ['Open <code>/reports</code>, choose <b>Products Without a Supplier</b>.', 'Choose <b>Product Report</b>, export CSV, Excel and PDF.'],
        expected: ['The gap report previews (may be empty).', 'Product Report previews 12 of 50 rows; all three files download with every row and column.'],
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings and permissions',
    cases: [
      {
        id: 'SET-01', title: 'Preferences', role: 'Any',
        steps: ['Open <code>/settings</code>, switch density and appearance.'],
        expected: ['The change applies immediately and persists after reload.'],
      },
      {
        id: 'SET-02', title: 'Roles matrix', role: 'Any',
        steps: ['Open <b>Roles &amp; Permissions</b>.'],
        expected: ['Matrix matches: Viewer read-only; Analyst + create/update/export; Manager + delete and audit; Administrator + settings and users.'],
      },
      {
        id: 'SET-03', title: 'Audit is Manager+', role: 'Analyst, then Manager',
        steps: ['As Priya Sharma open <code>/settings/audit</code>.', 'As Rahul Menon open it again.'],
        expected: ['Analyst is redirected to <code>/settings</code>; Manager sees the append-only log with field diffs.'],
      },
      {
        id: 'SET-04', title: 'API enforces permissions', role: 'Viewer',
        steps: ['As Arjun Nair, in the browser console run:<br/><code>fetch(\'/api/products/bulk\',{method:\'DELETE\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({ids:[\'prd-001\']})}).then(r=>r.status)</code>'],
        expected: ['Returns 403; nothing is deleted.'],
      },
    ],
  },
];
