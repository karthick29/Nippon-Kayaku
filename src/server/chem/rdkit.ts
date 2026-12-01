import 'server-only';
import type { MainModule as RDKitModule, Mol } from '@rdkit/rdkit';
import { hasSmartsSyntax } from '@/lib/drawing';
import { analyseMolJson, formatHill, hillKeys } from '@/lib/formula';
import { MAX_STRUCTURE_LENGTH } from '@/lib/validation';

/* ════════════════════════════════════════════════════════════════════
   Chemistry service — RDKit.js (WASM) on the Node runtime.

   Structures are parsed, canonicalised and depicted on the server so the
   browser never downloads the 7 MB WASM binary. The module is loaded
   once per process and held on globalThis (same reason as the store: a
   module-level variable would reload on every hot-reload edit).

   Two rules that will bite if ignored:
   1. Every Mol is WASM heap memory. Always release it — use `withMol`,
      never call `get_mol` and forget `.delete()`.
   2. `@rdkit/rdkit` must stay in `serverExternalPackages` (next.config.ts)
      so it's required from node_modules at runtime and can locate its
      `.wasm` file next to its JS.
   ════════════════════════════════════════════════════════════════════ */

declare global {
  var __astraRDKit: Promise<RDKitModule> | undefined;
}

export { MAX_STRUCTURE_LENGTH };

export function loadRDKit(): Promise<RDKitModule> {
  if (!globalThis.__astraRDKit) {
    globalThis.__astraRDKit = import('@rdkit/rdkit')
      .then(({ default: init }) => init())
      .catch((error: unknown) => {
        // Don't cache a failed load — let the next call retry.
        globalThis.__astraRDKit = undefined;
        throw error;
      });
  }
  return globalThis.__astraRDKit;
}

/**
 * A WebAssembly trap (stack overflow, out-of-bounds) leaves the module's heap in an
 * unknown state, and the singleton is shared by every request. Drop it so the next
 * call loads a fresh one, instead of failing every structure request until restart.
 *
 * A RangeError counts: when the JavaScript stack runs out before the WASM one, V8
 * unwinds through RDKit's frames with "Maximum call stack size exceeded" — no
 * destructors run, the stack pointer is never restored, and every later call on
 * that module traps (measured with a 20 000-atom chain).
 */
export function recoverFromTrap(error: unknown): boolean {
  const trapped = (typeof WebAssembly !== 'undefined' && error instanceof WebAssembly.RuntimeError) || error instanceof RangeError;
  if (trapped) {
    globalThis.__astraRDKit = undefined;
    return true;
  }
  return false;
}

/**
 * Parses `text` with `parse`, runs `fn`, and always frees the WASM memory. Returns null for
 * unparseable input — and for input RDKit cannot process without trapping, which
 * callers report as "not a valid structure" (a 422), never a 500.
 */
async function withParsed<T>(
  text: string,
  parse: (rdkit: RDKitModule, input: string) => Mol | null,
  fn: (mol: Mol, rdkit: RDKitModule) => T,
): Promise<T | null> {
  const input = text.trim();
  if (!input || input.length > MAX_STRUCTURE_LENGTH) return null;
  const rdkit = await loadRDKit();
  let mol: Mol | null = null;
  try {
    mol = parse(rdkit, input);
    return mol && mol.is_valid() ? fn(mol, rdkit) : null;
  } catch (error) {
    recoverFromTrap(error);
    return null;
  } finally {
    try {
      mol?.delete();
    } catch {
      /* the module was just discarded; there is nothing left to free */
    }
  }
}

/** Parses SMILES, runs `fn` on the molecule, and frees it. See `withParsed`. */
export function withMol<T>(smiles: string, fn: (mol: Mol, rdkit: RDKitModule) => T): Promise<T | null> {
  return withParsed(smiles, (rdkit, input) => rdkit.get_mol(input), fn);
}

export interface StructureInfo {
  /** RDKit canonical SMILES — the stored form. */
  canonicalSmiles: string;
  /** Standard InChIKey — identity for duplicate detection. Empty when InChI generation fails (e.g. some organometallics). */
  inchiKey: string;
  /** Hill formula of the whole structure, all components summed (e.g. salts, hydrates), isotopes labelled (CD4). */
  formula: string;
  /** Average molecular weight, 2 dp. */
  molecularWeight: number;
}

/**
 * Canonicalises a SMILES string and derives identity and formula. Null if it doesn't
 * parse — and for text that is not a molecule: search-pattern syntax (`C~C`), which
 * RDKit's SMILES reader accepts as radical carbons, and dummy atoms (`*`, `[*:1]`),
 * which have no fixed formula. `refusalFor` says which.
 */
export function describeStructure(smiles: string): Promise<StructureInfo | null> {
  if (hasSmartsSyntax(smiles.trim())) return Promise.resolve(null);
  return withMol(smiles, (mol, rdkit) => {
    const { counts, dummies } = analyseMolJson(mol.get_json());
    if (dummies > 0 || mol.get_num_atoms() === 0) return null;
    const inchi = mol.get_inchi();
    const descriptors = JSON.parse(mol.get_descriptors()) as { amw: number };
    return {
      canonicalSmiles: mol.get_smiles(),
      inchiKey: inchi ? rdkit.get_inchikey_for_inchi(inchi) : '',
      formula: formatHill(counts),
      molecularWeight: Math.round(descriptors.amw * 100) / 100,
    };
  });
}

/**
 * Why `text` is not a structure the catalogue can store, in words for a form. Call it
 * once `describeStructure` has returned null.
 */
export async function refusalFor(text: string): Promise<string> {
  if (hasSmartsSyntax(text.trim())) return 'Query patterns are not structures';
  const dummies = await withMol(text, (mol) => analyseMolJson(mol.get_json()).dummies > 0);
  return dummies ? 'R-group placeholders (*) are not structures' : 'Not a valid structure — check the SMILES string';
}

/* ── Calculated properties ──────────────────────────────────────── */

export interface StructureProperties {
  /** Hill formula, all components summed; isotopes labelled (CD4, 13CCH6O). */
  formula: string;
  /** Always null for a structure with a formula (see `NoFormulaAnalysis`). */
  formulaNote: null;
  /** Average molecular weight, g/mol, 2 dp. */
  molecularWeight: number;
  /** Monoisotopic mass, 4 dp — what a mass spectrometer reports. */
  exactMass: number;
  /** Mass percentage of each element (or labelled isotope), in formula order. Empty if a weight is unknown. */
  composition: Array<{ symbol: string; percent: number }>;
  /** Wildman–Crippen estimate of the octanol/water partition coefficient. An estimate, not a measurement. */
  logP: number;
  /** Topological polar surface area, Å². */
  tpsa: number;
  hBondDonors: number;
  hBondAcceptors: number;
  rotatableBonds: number;
  rings: number;
  aromaticRings: number;
  heavyAtoms: number;
  stereoCentres: number;
}

/**
 * The analysis of a structure with no fixed formula: R-group placeholders (dummy atoms)
 * and search patterns (SMARTS). Nothing is calculated for these. A dummy atom has no
 * mass, so a weight would describe only the atoms that were drawn.
 */
export interface NoFormulaAnalysis {
  formula: null;
  formulaNote: string;
  molecularWeight: null;
  exactMass: null;
  composition: [];
  logP: null;
  tpsa: null;
  hBondDonors: null;
  hBondAcceptors: null;
  rotatableBonds: null;
  rings: null;
  aromaticRings: null;
  heavyAtoms: null;
  stereoCentres: null;
}

export type StructureAnalysis = StructureProperties | NoFormulaAnalysis;

const SEARCH_PATTERN_NOTE = 'A search pattern has no fixed formula — properties apply to specific molecules.';
const DUMMY_ATOM_NOTE = 'R-group placeholders: no fixed formula';

const noFormula = (formulaNote: string): NoFormulaAnalysis => ({
  formula: null,
  formulaNote,
  molecularWeight: null,
  exactMass: null,
  composition: [],
  logP: null,
  tpsa: null,
  hBondDonors: null,
  hBondAcceptors: null,
  rotatableBonds: null,
  rings: null,
  aromaticRings: null,
  heavyAtoms: null,
  stereoCentres: null,
});

/** Standard atomic weights by formula key, read from RDKit once. An isotope uses its own mass: D is [2H], 13C is [13C]. */
const atomicWeights = new Map<string, number>();

function atomicWeight(rdkit: RDKitModule, key: string): number | null {
  const known = atomicWeights.get(key);
  if (known !== undefined) return known;
  // RDKit's SMILES reader has no [D] or [T]; deuterium and tritium are written as isotopes of H.
  const smiles = key === 'D' ? '[2H]' : key === 'T' ? '[3H]' : /^\d*[A-Z][a-z]?$/.test(key) ? `[${key}]` : null;
  if (!smiles) return null;
  let atom: Mol | null = null;
  try {
    atom = rdkit.get_mol(smiles);
    if (!atom || !atom.is_valid()) return null;
    const weight = (JSON.parse(atom.get_descriptors()) as { amw: number }).amw;
    atomicWeights.set(key, weight);
    return weight;
  } finally {
    atom?.delete();
  }
}

/**
 * The numbers a chemist reads off a structure — ChemDraw's "Analysis" window plus
 * the usual drug-likeness descriptors. Everything is calculated from the atoms and
 * bonds; nothing is looked up, so a novel structure gets the same treatment as a
 * catalogue one. Null if the text doesn't parse, and for a structure with no fixed
 * formula (see `structureAnalysis`).
 */
export async function structureProperties(smiles: string): Promise<StructureProperties | null> {
  const analysis = await structureAnalysis(smiles);
  if (!analysis || analysis.formula === null) return null;
  return analysis;
}

/**
 * The analysis shown beside the structure editor. A structure with no fixed formula
 * (dummy atoms, search patterns) gets the note and nothing calculated. Null only when
 * the text is not a structure at all.
 */
export async function structureAnalysis(smiles: string): Promise<StructureAnalysis | null> {
  const input = smiles.trim();
  if (hasSmartsSyntax(input)) return noFormula(SEARCH_PATTERN_NOTE);
  return withMol(input, (mol, rdkit): StructureAnalysis | null => {
    if (mol.get_num_atoms() === 0) return null;
    const { counts, dummies } = analyseMolJson(mol.get_json());
    if (dummies > 0) return noFormula(DUMMY_ATOM_NOTE);

    const d = JSON.parse(mol.get_descriptors()) as Record<string, number>;
    // Percentages come from the same weights RDKit sums for `amw`, one per formula entry.
    const keys = hillKeys(counts);
    const weights = keys.map((key) => atomicWeight(rdkit, key));
    const masses = keys.map((key, i) => (weights[i] ?? 0) * (counts.get(key) ?? 0));
    const total = masses.reduce((sum, mass) => sum + mass, 0);
    const round = (value: number, dp: number) => Math.round(value * 10 ** dp) / 10 ** dp;

    return {
      formula: formatHill(counts),
      formulaNote: null,
      molecularWeight: round(d.amw!, 2),
      exactMass: round(d.exactmw!, 4),
      composition:
        total > 0 && weights.every((weight) => weight !== null)
          ? keys.map((key, i) => ({ symbol: key, percent: round((masses[i]! / total) * 100, 2) }))
          : [],
      logP: round(d.CrippenClogP!, 2),
      tpsa: round(d.tpsa!, 2),
      hBondDonors: d.NumHBD!,
      hBondAcceptors: d.NumHBA!,
      rotatableBonds: d.NumRotatableBonds!,
      rings: d.NumRings!,
      aromaticRings: d.NumAromaticRings!,
      heavyAtoms: d.NumHeavyAtoms!,
      stereoCentres: d.NumAtomStereoCenters!,
    };
  });
}

/* ── Checking a drawing ─────────────────────────────────────────── */

export interface CheckedStructure {
  kind: 'SMILES' | 'SMARTS';
  /** Canonical SMILES, or the SMARTS pattern as written. */
  structure: string;
}

/**
 * Confirms that RDKit can read what the structure editor wrote, before the editor
 * closes. Returns canonical SMILES for a molecule; with `allowQuery`, a pattern
 * that is (or can only be) SMARTS is accepted as written. Null if neither reads.
 *
 * Without `allowQuery` a pattern is refused — search-pattern syntax, and dummy atoms
 * (wildcards) — because a drawing that is not a molecule must not be stored as one.
 *
 * The order — SMARTS first when the text uses SMARTS-only syntax, otherwise SMILES
 * first — is the same one structure search applies (`parseQuery`), so a drawing
 * is searched for exactly as it was checked.
 */
export async function checkStructure(text: string, allowQuery: boolean): Promise<CheckedStructure | null> {
  const input = text.trim();
  if (!input || input.length > MAX_STRUCTURE_LENGTH) return null;

  if (!hasSmartsSyntax(input)) {
    const canonical = await withMol(input, (mol) => {
      if (mol.get_num_atoms() === 0) return null;
      if (!allowQuery && analyseMolJson(mol.get_json()).dummies > 0) return null;
      return mol.get_smiles();
    });
    if (canonical) return { kind: 'SMILES', structure: canonical };
  }
  return allowQuery ? readAsSmarts(input) : null;
}

async function readAsSmarts(input: string): Promise<CheckedStructure | null> {
  const rdkit = await loadRDKit();
  let pattern: Mol | null = null;
  try {
    pattern = rdkit.get_qmol(input);
    return pattern && pattern.is_valid() && pattern.get_num_atoms() > 0 ? { kind: 'SMARTS', structure: input } : null;
  } catch (error) {
    recoverFromTrap(error);
    return null;
  } finally {
    try {
      pattern?.delete();
    } catch {
      /* the module was just discarded; there is nothing left to free */
    }
  }
}

/* ── Formula ────────────────────────────────────────────────────── */

/**
 * Hill-order formula counted from the actual atoms, or null when the molecule has dummy
 * atoms: they have no element, so a formula would silently leave them out.
 *
 * Not taken from the InChI: InChI neutralises charged components, so
 * Pd(OAc)₂ would come out as 2×acetic acid + Pd — two hydrogens too many.
 */
export function hillFormula(mol: Mol): string | null {
  const { counts, dummies } = analyseMolJson(mol.get_json());
  return dummies > 0 ? null : formatHill(counts);
}

/* ── Editor interchange ─────────────────────────────────────────── */

/**
 * A 2D molfile of `smiles` for the structure editor, or null if it doesn't parse.
 *
 * The editor is loaded from a molfile rather than a SMILES string. Ketcher's own
 * SMILES import invents E/Z geometry for unspecified double bonds and drops
 * isotope/charge detail on some inputs; a molfile from RDKit avoids that (456 of
 * 465 test structures round-trip identically, against 427 via SMILES). Double bonds
 * with unspecified stereo are written "either" so the editor keeps them unspecified,
 * and the counts line carries the absolute-stereo flag so stereocentres stay set.
 *
 * CoordGen draws nicer layouts but does not terminate on macrocycles (a 40-membered
 * ring never returns, and it blocks the event loop), so rings of 30+ atoms fall back
 * to RDKit's own depictor.
 */
export function molfileFor(smiles: string): Promise<string | null> {
  return withMol(smiles, (mol, rdkit) => {
    let macrocycle = false;
    const query = rdkit.get_qmol('[r{30-}]');
    if (query) {
      try {
        macrocycle = mol.get_substruct_match(query) !== '{}';
      } finally {
        query.delete();
      }
    }
    mol.set_new_coords(!macrocycle);
    const lines = mol.get_molblock().split('\n');
    // V2000 counts line: columns 12–14 hold the chiral flag.
    if (lines[3] && /V2000/.test(lines[3])) lines[3] = lines[3].slice(0, 12) + '  1' + lines[3].slice(15);
    return lines.join('\n');
  });
}

/**
 * A 2D query molfile for a SMARTS pattern, or null if it doesn't parse. A plain SMILES
 * reads too. The editor reopens it as a query, so atom lists (an 'L' atom with an ALS
 * line) and query bonds ("any", "single or aromatic") survive — a molecule molfile
 * would lose them.
 *
 * RDKit's own depictor draws it, never CoordGen: a pattern's ring sizes are not
 * measured before the layout runs, and CoordGen does not terminate on macrocycles.
 */
export function queryMolfileFor(smarts: string): Promise<string | null> {
  return withParsed(
    smarts,
    (rdkit, input) => rdkit.get_qmol(input),
    (query) => {
      if (query.get_num_atoms() === 0) return null;
      query.set_new_coords(false);
      return query.get_molblock();
    },
  );
}

/* ── Depiction ──────────────────────────────────────────────────── */

/** Sentinel highlight colour (pure magenta) — swapped for a theme token after drawing. */
const HIGHLIGHT_SENTINEL: [number, number, number] = [1, 0, 1];

export interface DepictOptions {
  width?: number;
  height?: number;
  /** Atom / bond indices to highlight, e.g. from a substructure match. */
  highlight?: { atoms: number[]; bonds: number[] };
}

/**
 * Draws a structure as an inline-safe SVG string, or null if it doesn't parse.
 *
 * RDKit draws CPK element colours on a white rectangle. We draw with no
 * background and rewrite every colour to `currentColor`, so the
 * structure inherits text colour and works in light and dark themes
 * without introducing colour tokens. Highlights are drawn behind the bonds
 * in the primary tint (--vbds-primary-border), so the fragment stays legible.
 */
/* ── Depiction cache ────────────────────────────────────────────── */

/**
 * Search results draw their thumbnails on every render — 24 per text search, up to 60
 * wide structures per structure search — and drawing is the costly part. Drawings are
 * kept on globalThis, like the store, so they survive hot reload. Only a successful
 * drawing is kept: a refused structure is checked again on every call, as before.
 *
 * The key holds the input and every option that changes the drawing (size and
 * highlight), so a thumbnail is never served at another size or with another highlight.
 * A hit moves its entry to the back of the map, so the front is always the least
 * recently used entry, and that is the one the cap evicts.
 */
const DEPICTION_CACHE_LIMIT = 500;

interface DepictionCache {
  svg: Map<string, string>;
  hits: number;
  misses: number;
}

declare global {
  var __astraDepictions: DepictionCache | undefined;
}

function depictionCache(): DepictionCache {
  return (globalThis.__astraDepictions ??= { svg: new Map(), hits: 0, misses: 0 });
}

function rememberDepiction(cache: DepictionCache, key: string, svg: string): void {
  cache.svg.delete(key);
  cache.svg.set(key, svg);
  while (cache.svg.size > DEPICTION_CACHE_LIMIT) {
    const oldest = cache.svg.keys().next().value;
    if (oldest === undefined) break;
    cache.svg.delete(oldest);
  }
}

/** Entries held, lookups served from the cache, and lookups that drew or failed, since the process started. */
export function depictionCacheStats(): { entries: number; hits: number; misses: number; limit: number } {
  const cache = depictionCache();
  return { entries: cache.svg.size, hits: cache.hits, misses: cache.misses, limit: DEPICTION_CACHE_LIMIT };
}

/** A depiction, and whether it was served from the cache rather than drawn. */
export interface Depiction {
  svg: string | null;
  cached: boolean;
}

export function depictStructure(smiles: string, options: DepictOptions = {}): Promise<string | null> {
  return depictStructureCached(smiles, options).then((depiction) => depiction.svg);
}

/** `depictStructure`, also reporting whether the drawing came from the cache. */
export function depictStructureCached(smiles: string, options: DepictOptions = {}): Promise<Depiction> {
  const { width = 240, height = 180, highlight } = options;
  const cache = depictionCache();
  // JSON, not a separator: a CXSMILES suffix can contain any character.
  const key = JSON.stringify([smiles.trim(), width, height, highlight ?? null]);
  const known = cache.svg.get(key);
  if (known !== undefined) {
    cache.hits += 1;
    rememberDepiction(cache, key, known);
    return Promise.resolve({ svg: known, cached: true });
  }
  cache.misses += 1;
  return withMol(smiles, (mol) => {
    const svg = mol.get_svg_with_highlights(
      JSON.stringify({
        width,
        height,
        clearBackground: false,
        // Cap the scale-up so a 4-atom molecule isn't drawn giant next to a 40-atom one;
        // large molecules still shrink to fit. Based on the limiting dimension so a
        // short, wide box (result cards) scales the same as a 4:3 one.
        fixedBondLength: Math.round(Math.min(width, height * (4 / 3)) / 7),
        bondLineWidth: 1.5,
        highlightBondWidthMultiplier: 14,
        padding: 0.08,
        addStereoAnnotation: true,
        highlightColour: HIGHLIGHT_SENTINEL,
        ...(highlight ? { atoms: highlight.atoms, bonds: highlight.bonds } : {}),
      }),
    );
    return themeSvg(svg);
  }).then((svg) => {
    const depicted = svg && UNSAFE_SVG.test(svg) ? null : svg;
    if (depicted) rememberDepiction(cache, key, depicted);
    return { svg: depicted, cached: false };
  });
}

/**
 * The SVG is rendered inline (it must be, for currentColor theming), so
 * refuse anything script-capable. RDKit draws labels as paths and never
 * echoes input text — verified against CXSMILES label injection — so this
 * is a backstop against a future RDKit change, not the primary control.
 */
const UNSAFE_SVG = /<script|<foreignObject|<iframe|<object|<embed|\son[a-z]+\s*=|javascript:/i;

/** Strips the XML prolog, makes the SVG responsive, and maps colours to theme values. */
function themeSvg(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*\?>\s*/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s(width|height)='\d+px'/g, '')
    .replace(/#FF00FF/gi, 'var(--vbds-primary-border)')
    .replace(/#[0-9A-F]{6}/gi, 'currentColor');
}
