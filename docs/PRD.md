# ASTRA — Product Requirements Document

| | |
|---|---|
| **Product** | ASTRA — chemical intelligence platform for Acme Chemicals (placeholder client) |
| **Status** | Version 1 built; not yet deployed |
| **Document owner** | Product owner, ASTRA |
| **Last updated** | 2026-11-18 |
| **Related** | [Functional flows (PDF)](ASTRA-Functional-Flows.pdf) · [Implementation flows (PDF)](ASTRA-Implementation-Flows.pdf) · [Steps to reproduce (PDF)](ASTRA-Test-Steps.pdf) · [User flows](USER-FLOWS.md) · [Architecture](ARCHITECTURE.md) · [API](API.md) · [Data model](DATA-MODEL.md) |

---

## 1. Summary

ASTRA is an internal web application for Acme Chemicals business teams. It answers four questions
that today take spreadsheets, e-mail and phone calls:

1. **Who can make this molecule?** — find a chemical by name, CAS number, synonym, formula or
   drawn structure, and see every supplier that can produce it.
2. **What can this site actually do?** — assess a supplier's staffing and plant capability.
3. **What does our portfolio look like?** — management reporting across products and suppliers.
4. **What is this made from, and what depends on it?** — synthesis routes and supply risk.

ASTRA is **not** an e-commerce site. There are no prices, carts, orders or checkout, and there
should never be.

---

## 2. Problem

Sourcing, technical and management teams hold the same information in separate places: product
lists in spreadsheets, supplier capability in visit reports, synthesis knowledge in chemists'
heads. Consequences:

- Finding every qualified supplier for a molecule means asking several people.
- A molecule recorded under a trade name, a different CAS format or only as a drawing is missed.
- Nobody can see quickly that a commercial product depends on a single-source intermediate.
- Portfolio reports are rebuilt by hand each time they are asked for.

---

## 3. Goals and non-goals

### Goals

| # | Goal |
|---|---|
| G1 | One place to search the chemical catalogue by text **or chemical structure**. |
| G2 | Show, for any product, every company that can supply it and what those sites can do. |
| G3 | Record how products are made and expose single-source supply risk automatically. |
| G4 | Give management live portfolio analytics and exportable reports. |
| G5 | Control who can read, change and delete data, with a complete audit trail. |
| G6 | Run with `npm run dev` and no configuration, so it can be demonstrated anywhere. |

### Non-goals

- Pricing, quoting, ordering or any commercial transaction.
- Replacing a full electronic lab notebook or ChemDraw's publication and NMR-prediction tools.
- Storing document files (documents are metadata only in version 1).
- Public or customer-facing access.

---

## 4. Users

| Persona | Role in ASTRA | Main jobs |
|---|---|---|
| Sourcing / business development | Analyst or Manager | Find suppliers for a molecule; compare their capability; flag gaps |
| Technical / process chemist | Analyst | Record structures and synthesis routes; review seeded routes |
| Category or business manager | Manager | Portfolio decisions; delete obsolete records; read the audit log |
| Leadership | Viewer | Dashboard and analytics |
| System administrator | Administrator | Users, roles and master data |

### Roles and permissions

| Permission | Viewer | Analyst | Manager | Administrator |
|---|:-:|:-:|:-:|:-:|
| Read products, companies, reports, settings | ✓ | ✓ | ✓ | ✓ |
| Create and update products; update companies | | ✓ | ✓ | ✓ |
| Export reports | | ✓ | ✓ | ✓ |
| Delete products; create and delete companies | | | ✓ | ✓ |
| Read the audit log | | | ✓ | ✓ |
| Manage settings and users | | | | ✓ |

Permissions are enforced on every API route; the interface hides what a role cannot do as a
courtesy, never as the control.

---

## 5. Functional requirements

Each requirement has an ID for traceability to the test handbook (`ASTRA-Test-Steps.pdf`), whose
case IDs are given in brackets. **Status** is the state of version 1.

### 5.1 Access

| ID | Requirement | Status |
|---|---|---|
| FR-AUTH-1 | Users sign in with their company e-mail; signed-out visitors are redirected to sign-in and returned to the page they asked for afterwards. [AUTH-01, 02] | Built |
| FR-AUTH-2 | Unknown and deactivated accounts are refused with a clear message. [AUTH-03, 04] | Built |
| FR-AUTH-3 | Sessions last one working day (8 hours) and can be ended with Sign out. [AUTH-06] | Built |
| FR-AUTH-4 | Passwords are verified against a stored hash. | **Not built** — any password of 4+ characters is accepted; see §9 |
| FR-RBAC-1 | The four roles in §4 are enforced on every API route, page and action. [SET-03, 04, LIST-02] | Built |

### 5.2 Navigation and search

| ID | Requirement | Status |
|---|---|---|
| FR-NAV-1 | A command palette (⌘K / Ctrl K / `/`) searches products, companies, applications and locations at once and says which field matched. [NAV-01, 02] | Built |
| FR-SRCH-1 | Text search matches name, CAS (with or without hyphens), synonym, formula, application, company and capability, with matched text highlighted. [SRCH-01, 02] | Built |
| FR-SRCH-2 | Results can be filtered by status, application, category, location and **supplier capability**, and sorted. [SRCH-03] | Built |
| FR-SRCH-3 | All search state lives in the URL so any result set can be shared. [SRCH-05] | Built |
| FR-SSRCH-1 | Structure search supports **substructure** (SMILES or SMARTS, matched atoms highlighted), **similarity** (Tanimoto with an adjustable threshold) and **exact** (InChIKey, distinguishing stereoisomers). [SSRCH-01–04] | Built |

### 5.3 Structure editor (ChemDraw-style)

| ID | Requirement | Status |
|---|---|---|
| FR-ED-1 | Users can draw a structure in a built-in editor wherever a structure is entered (search, product forms, route inputs). [EDIT-01] | Built |
| FR-ED-2 | A structure can be placed by **name or CAS number** from the catalogue; close matches are suggested. [EDIT-02–04] | Built (catalogue names only by default) |
| FR-ED-3 | Structure files can be opened or dropped: MOL, SDF, CDXML, CDX, KET, SMILES, InChI. Unreadable files are reported. [EDIT-05, 06] | Built (binary CDX untested with a real ChemDraw file) |
| FR-ED-4 | A live analysis strip shows formula, molecular weight, exact mass, cLogP, TPSA, H-bond donors/acceptors, rotatable bonds and elemental analysis. [EDIT-01, 02] | Built |
| FR-ED-5 | What the editor returns means what was drawn: query features are refused where a molecule is stored, reactions are refused outside route drawing, and the result is checked by RDKit before the dialog closes. [EDIT-07, 09] | Built |
| FR-ED-6 | Leaving with a changed drawing asks for confirmation. [EDIT-08] | Built |
| FR-ED-7 | Systematic (IUPAC) names outside the catalogue can be converted to structures. | Available behind `ASTRA_NAME_LOOKUP=opsin` (sends names to EBI's public service); off by default |

### 5.4 Products

| ID | Requirement | Status |
|---|---|---|
| FR-PROD-1 | A product table with sorting, column resize and visibility, pagination and filters. [LIST-01] | Built |
| FR-PROD-2 | Bulk edit of status, application and category; bulk soft-delete (Manager+). [LIST-03, 04] | Built |
| FR-PROD-3 | Export the rows and columns on screen to CSV or Excel. [LIST-05] | Built |
| FR-PROD-4 | Import products from CSV with every row validated and previewed; only valid rows are created. [LIST-06] | Built (CSV only, not native .xlsx) |
| FR-PROD-5 | A three-step wizard creates a product with company mapping, validates each step, autosaves a draft and previews the structure live. CAS numbers are checksum-validated. [NEW-01–05] | Built |
| FR-PROD-6 | A product profile with Overview, Companies, Synthesis, Documents, History and Analytics tabs, each linkable by URL. [PROD-01] | Built |
| FR-PROD-7 | Calculated properties (exact mass, cLogP, TPSA, H-bond counts, rings, stereocentres, elemental analysis) shown and labelled as estimates. [PROD-03] | Built |
| FR-PROD-8 | Structure export: copy SMILES, download MOL, SVG and PNG. [PROD-04] | Built |
| FR-PROD-9 | Edit with a field-level audit diff; duplicate; soft delete. [PROD-05–07] | Built |
| FR-PROD-10 | Molecular formulas display with subscripts; product lists show molecule thumbnails. | Built |
| FR-PROD-11 | Documents can be uploaded and downloaded. | **Not built** — metadata only; download control disabled |

### 5.5 Synthesis and supply risk

| ID | Requirement | Status |
|---|---|---|
| FR-SYN-1 | A product can have several synthesis routes; each input is a catalogue product or an external substance, with a role (building block, reagent, catalyst, solvent) and optional quantity. [SYN-01, 07] | Built |
| FR-SYN-2 | Each route is shown as a reaction scheme derived from its inputs. [SYN-01] | Built |
| FR-SYN-3 | A route can be filled by **drawing the reaction**; inputs are recognised and matched to the catalogue. [SYN-04, 05] | Built |
| FR-SYN-4 | Routes that would create a loop, reference unknown products or use the product as its own input are refused with the reason on the field. [SYN-06] | Built |
| FR-SYN-5 | A supply-risk callout appears when the preferred route depends on a catalogue input with one or no supplier. | Built |
| FR-SYN-6 | Where-used lists every product made from this one, through intermediates. [SYN-02] | Built |
| FR-SYN-7 | Routes carry a review status; seeded routes start “Awaiting chemist review”. | Built |

### 5.6 Companies

| ID | Requirement | Status |
|---|---|---|
| FR-COMP-1 | A company table with search, location filter and export. [COMP-01] | Built |
| FR-COMP-2 | A company profile with Overview, Equipment (including capabilities the site lacks), Products, Capabilities and Analytics. [COMP-02] | Built |
| FR-COMP-3 | Create and edit companies in the interface. | **Not built** — API and repository support exist; no form |

### 5.7 Insight

| ID | Requirement | Status |
|---|---|---|
| FR-INS-1 | Dashboard with six KPIs linked to filtered lists, status and trend charts, ranked lists, latest products and recent activity. [DASH-01–04] | Built |
| FR-INS-2 | Analytics page with nine charts across portfolio, footprint and capability. [ANA-01] | Built |
| FR-INS-3 | Every chart has value labels and a table view. [DASH-03] | Built |
| FR-INS-4 | Six reports — Product, Company, Commercial, Development, Capability, Products Without a Supplier — previewed and exported to CSV, Excel and PDF. [REP-01] | Built |

### 5.8 Administration

| ID | Requirement | Status |
|---|---|---|
| FR-ADM-1 | Per-device preferences: theme, density, tooltips, destructive-action confirmation, recent searches. [SET-01] | Built |
| FR-ADM-2 | Roles and permissions matrix generated from the enforced map. [SET-02] | Built |
| FR-ADM-3 | Append-only audit log with field-level diffs (Manager+). [SET-03] | Built |
| FR-ADM-4 | Users and master data (applications, locations, statuses, categories, equipment) listed with usage counts. | Built (read-only) |
| FR-ADM-5 | Create, deactivate and change the role of users in the interface. | **Not built** |

---

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| **Setup** | Runs with `npm install && npm run dev` and no environment variables. Any new required setting must have a working default. |
| **Data** | In-memory seed corpus by default; PostgreSQL via Prisma behind the same repository interface (`ASTRA_DATA_SOURCE=prisma`). Both enforce the same rules. |
| **Chemistry accuracy** | Seed structures verified against PubChem by InChIKey, formula and weight (`npm run check:structures`). Stored SMILES are canonicalised by RDKit. |
| **Robustness** | Malformed or pathological structures return a 422 with a reason, never a 500 or a stuck server (RDKit traps are caught and the module reloaded). |
| **Performance** | The structure editor (~3.3 MB) loads only when first opened. Structure search runs in memory in milliseconds for the current catalogue; a large corpus should move to the PostgreSQL RDKit cartridge. |
| **Security** | Signed, HttpOnly session cookies; permission checks on every API route; soft delete; append-only audit. Names typed in the editor never leave the server unless OPSIN is explicitly enabled. |
| **Accessibility** | Keyboard reachable actions, visible focus, chart table views, colour palette validated for colour-vision deficiency. |
| **Quality gates** | `npm run typecheck`, `npm run build`, `npm run check:structures` and `npm run check:drawing` must pass before release. |

---

## 7. Success measures (proposed)

These are proposals for the product owner to confirm; none is instrumented in version 1.

| Measure | Target |
|---|---|
| Time to list every qualified supplier for a known molecule | Under 1 minute |
| Commercial products with a recorded, chemist-reviewed route | 80% within six months of launch |
| Single-source inputs on preferred routes identified | 100% (automatic once routes are recorded) |
| Monthly active users in sourcing and technical teams | Majority of each team within three months |

---

## 8. Release status

Version 1 is merged to `main` (PR #1). It has **not been deployed**; there is no hosting
configuration in the repository. The test handbook lists 65 manual cases; automated end-to-end
tests are not part of version 1.

---

## 9. Risks and open decisions

| # | Item | Impact | Decision needed from |
|---|---|---|---|
| R1 | **Passwords are not verified.** Any password of 4+ characters works for a known e-mail, and the sign-in page lists the accounts. | Must be fixed (or put behind company single sign-on) before any shared deployment. | IT / security |
| R2 | **No deployment target.** Hosting, `AUTH_SECRET`, and PostgreSQL for durable data are undecided. | Writes on the default in-memory store are lost on restart. | IT |
| R3 | **OPSIN name lookup** sends typed names to an external service. | Off by default; enabling it is a data-handling decision. | Security / product owner |
| R4 | **Seeded synthesis routes are unreviewed** literature summaries. | Should not be relied on until a chemist reviews them. | Technical lead |
| R5 | **Binary CDX import** is untested against real ChemDraw files. | ChemDraw users may hit unreadable files. | QA with sample files |
| R6 | **Company and user maintenance** have no interface. | Changes need a developer or the API. | Product owner (prioritise) |

---

## 10. Future scope (candidates, not committed)

- Single sign-on and real password verification (R1).
- Document storage with upload and download.
- Company and user create/edit forms.
- Native `.xlsx` import.
- Structure search in PostgreSQL with the RDKit cartridge for a large catalogue.
- Storing reaction schemes with atom mapping, and stoichiometry, if chemists need more than the
  current input list.
- Automated end-to-end tests built from the test handbook.
