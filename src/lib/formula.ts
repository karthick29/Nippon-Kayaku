/* ════════════════════════════════════════════════════════════════════
   Molecular formula helpers — framework-free, safe on client and server.

   Element counts are the unit of comparison, so differently written
   formulas compare equal: 'SOCl2' ≡ 'Cl2OS', 'C6H5N3O·H2O' ≡ 'C6H7N3O2'.

   Isotopes are counted apart from their element. Deuterium and tritium
   are written D and T (CD4, C6D6, CHD3). Any other isotope carries its
   mass number in front (13C, 15N), and such entries are written first:
   '13CCH6O' is ethanol-1-13C. A mass number written after a count would
   read as part of that count, so the labels never follow one.
   ════════════════════════════════════════════════════════════════════ */

export type ElementCounts = Map<string, number>;

// Element symbols by atomic number (index = Z), IUPAC, up to oganesson.
// Index 0 is not an element: RDKit reports a dummy atom ('*') as Z 0.
// prettier-ignore
const ELEMENTS = ['',
  'H','He',
  'Li','Be','B','C','N','O','F','Ne',
  'Na','Mg','Al','Si','P','S','Cl','Ar',
  'K','Ca','Sc','Ti','V','Cr','Mn','Fe','Co','Ni','Cu','Zn','Ga','Ge','As','Se','Br','Kr',
  'Rb','Sr','Y','Zr','Nb','Mo','Tc','Ru','Rh','Pd','Ag','Cd','In','Sn','Sb','Te','I','Xe',
  'Cs','Ba','La','Ce','Pr','Nd','Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu',
  'Hf','Ta','W','Re','Os','Ir','Pt','Au','Hg','Tl','Pb','Bi','Po','At','Rn',
  'Fr','Ra','Ac','Th','Pa','U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm','Md','No','Lr',
  'Rf','Db','Sg','Bh','Hs','Mt','Ds','Rg','Cn','Nh','Fl','Mc','Lv','Ts','Og'];

/** The element symbol for atomic number `z` (1–118), or undefined. */
export function elementSymbol(z: number): string | undefined {
  return z > 0 ? ELEMENTS[z] : undefined;
}

function add(counts: ElementCounts, key: string, n: number): void {
  if (n) counts.set(key, (counts.get(key) ?? 0) + n);
}

/**
 * The key an element is counted under. `mass` is the mass number, 0 when the
 * isotope is unspecified: 'C', '13C', 'D' (2H) and 'T' (3H), 'H' (1H).
 */
function keyFor(symbol: string, mass: number): string {
  if (!mass) return symbol;
  if (symbol === 'H') return mass === 2 ? 'D' : mass === 3 ? 'T' : mass === 1 ? 'H' : `${mass}H`;
  return `${mass}${symbol}`;
}

/** The element an entry counts toward: D and T are hydrogen, 13C is carbon. */
function baseOf(key: string): string {
  if (key === 'D' || key === 'T') return 'H';
  return key.replace(/^\d+/, '');
}

/** Position of an entry within its element: H, then D, then T; labelled isotopes by mass number. */
function massOrder(key: string): number {
  const mass = /^\d+/.exec(key);
  if (mass) return Number(mass[0]);
  return key === 'D' ? 2 : key === 'T' ? 3 : 1;
}

/**
 * Parses a written formula into element counts. Handles hydrate / salt
 * separators ('·', '.') with an optional leading multiplier ('CuSO4·5H2O').
 * On the first component a leading number is an isotope's mass number ('13CH4');
 * '2H' is read as deuterium. Returns null for anything it can't read, including
 * parentheses and charges.
 */
export function parseFormula(formula: string): ElementCounts | null {
  const counts: ElementCounts = new Map();
  for (const [index, component] of formula.trim().split(/[·.]/).entries()) {
    const leading = index > 0 ? /^(\d*)(?=[A-Z])/.exec(component) : null;
    const multiplier = leading?.[1] ? Number(leading[1]) : 1;
    const body = component.slice(leading?.[1]?.length ?? 0);
    if (!/^(?:\d*[A-Z][a-z]?\d*)+$/.test(body)) return null;

    for (const [, mass = '', symbol, n] of body.matchAll(/(\d*)([A-Z][a-z]?)(\d*)/g)) {
      const massNumber = mass ? Number(mass) : 0;
      if (mass && (massNumber === 0 || symbol === 'D' || symbol === 'T')) return null;
      add(counts, keyFor(symbol!, massNumber), (n ? Number(n) : 1) * multiplier);
    }
  }
  return counts;
}

interface MolJsonAtom {
  z?: number;
  isotope?: number;
  impHs?: number;
}

export interface MolAtoms {
  /** Element and isotope counts, keyed as `hillKeys` orders them. Dummy atoms are not counted. */
  counts: ElementCounts;
  /** Dummy atoms ('*', '[*:1]'). They are R-group placeholders: no element, no mass, so no fixed formula. */
  dummies: number;
}

/** Counts atoms from RDKit's `get_json()` output — real atoms, so charged components stay correct. */
export function analyseMolJson(json: string): MolAtoms {
  const parsed = JSON.parse(json) as {
    defaults: { atom: { z: number; isotope?: number; impHs: number } };
    molecules: Array<{ atoms: MolJsonAtom[] }>;
  };
  const defaults = parsed.defaults.atom;
  const counts: ElementCounts = new Map();
  let dummies = 0;
  for (const atom of parsed.molecules.flatMap((m) => m.atoms)) {
    const z = atom.z ?? defaults.z;
    if (z === 0) {
      dummies += 1;
      continue;
    }
    add(counts, keyFor(elementSymbol(z) ?? `Z${z}`, atom.isotope ?? defaults.isotope ?? 0), 1);
    add(counts, 'H', atom.impHs ?? defaults.impHs);
  }
  return { counts, dummies };
}

/** Element counts from RDKit's `get_json()` output. See `analyseMolJson` for dummy atoms. */
export function countMolJson(json: string): ElementCounts {
  return analyseMolJson(json).counts;
}

/**
 * The order entries appear in a formula string. Labelled isotopes come first,
 * each in Hill order of its element; then the plain entries in Hill order:
 * carbon first, then hydrogen (with D and T after H, as in CHD3), then the rest
 * alphabetically. With no carbon everything is alphabetical, hydrogen included.
 */
export function hillKeys(counts: ElementCounts): string[] {
  const keys = [...counts.keys()];
  const hasCarbon = keys.some((key) => baseOf(key) === 'C');
  const group = (key: string) => (!hasCarbon || baseOf(key) === 'C' ? 0 : baseOf(key) === 'H' ? 1 : 2);
  const order = (a: string, b: string) =>
    group(a) - group(b) ||
    (baseOf(a) < baseOf(b) ? -1 : baseOf(a) > baseOf(b) ? 1 : 0) ||
    massOrder(a) - massOrder(b);
  const labelled = keys.filter((key) => /^\d/.test(key)).sort(order);
  const plain = keys.filter((key) => !/^\d/.test(key)).sort(order);
  return [...labelled, ...plain];
}

/** Formula string from element counts, in `hillKeys` order: 'C6H6', 'CD4', '13CCH6O'. */
export function formatHill(counts: ElementCounts): string {
  return hillKeys(counts)
    .map((key) => {
      const n = counts.get(key) ?? 0;
      return `${key}${n === 1 ? '' : n}`;
    })
    .join('');
}

/** True when two formulas describe the same element counts, however they're written. */
export function sameFormula(a: string, b: string): boolean {
  const ca = parseFormula(a);
  const cb = parseFormula(b);
  return ca !== null && cb !== null && formatHill(ca) === formatHill(cb);
}
