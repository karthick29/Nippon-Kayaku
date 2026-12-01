/* ════════════════════════════════════════════════════════════════════
   npm run check:structures

   Verifies every seed structure in src/data/products.ts and every external
   route input in src/data/routes.ts, offline:
     • SMILES parses and is already in RDKit canonical form
     • stored InChIKey matches the one RDKit derives from the SMILES
     • element counts match the seed's molecular formula
     • average MW is within 0.1 of the seed's molecular weight

   The SMILES/InChIKey pairs were sourced from PubChem by CAS number, so a
   match here means structure, formula, weight and CAS all agree. The
   formula check alone would NOT catch a wrong enantiomer — the InChIKey
   check does. Exits non-zero on any failure.
   ════════════════════════════════════════════════════════════════════ */

import initRDKit from '@rdkit/rdkit';
import { buildProducts } from '../src/data/products';
import { buildRoutes } from '../src/data/routes';
import { hasSmartsSyntax } from '../src/lib/drawing';
import { isValidCasChecksum } from '../src/lib/validation';
import { analyseMolJson, countMolJson, formatHill, sameFormula } from '../src/lib/formula';

/* Structures the seed does not contain. Each must give the formula and weight RDKit
   derives (isotopes at their own masses, heavy elements by symbol), or be refused as a
   stored structure: search patterns and dummy atoms have no fixed formula. */
const EXTRA_STRUCTURES: Array<{ name: string; smiles: string; formula: string; molecularWeight: number }> = [
  { name: 'tetradeuteriomethane', smiles: '[2H]C([2H])([2H])[2H]', formula: 'CD4', molecularWeight: 20.07 },
  { name: 'hexadeuteriobenzene', smiles: '[2H]c1c([2H])c([2H])c([2H])c([2H])c1[2H]', formula: 'C6D6', molecularWeight: 84.15 },
  { name: 'ethanol-1-13C', smiles: '[13CH3]CO', formula: '13CCH6O', molecularWeight: 47.06 },
  { name: 'ammonia-15N', smiles: '[15NH3]', formula: '15NH3', molecularWeight: 18.02 },
  { name: 'uranium dioxide', smiles: 'O=[U]=O', formula: 'O2U', molecularWeight: 270.03 },
  { name: 'thorium', smiles: '[Th]', formula: 'Th', molecularWeight: 232.04 },
  { name: 'francium chloride', smiles: '[Fr]Cl', formula: 'ClFr', molecularWeight: 258.45 },
];

/** Text the stored-structure path must refuse: a search pattern, or one with R-group placeholders. */
const REFUSED_AS_STRUCTURE = ['C~C', 'c1ccccc1~*', '[#6]~[#6]', '*CC*', '*CO', '[*:1]CC[*:2]'];

async function main(): Promise<void> {
  const rdkit = await initRDKit();
  const products = buildProducts(() => '', () => '');
  const failures: string[] = [];
  const withoutStructure: string[] = [];

  for (const p of products) {
    if (!p.smiles) {
      withoutStructure.push(`${p.name} (${p.casNumber})`);
      continue;
    }
    const label = `${p.name} (${p.casNumber})`;
    const mol = rdkit.get_mol(p.smiles);
    if (!mol) {
      failures.push(`${label}: SMILES does not parse — ${p.smiles}`);
      continue;
    }
    try {
      const canonical = mol.get_smiles();
      const inchi = mol.get_inchi();
      const inchiKey = inchi ? rdkit.get_inchikey_for_inchi(inchi) : '';
      const formula = formatHill(countMolJson(mol.get_json()));
      const { amw } = JSON.parse(mol.get_descriptors()) as { amw: number };

      if (canonical !== p.smiles) failures.push(`${label}: not canonical — store ${canonical}`);
      if (inchiKey !== p.inchiKey) failures.push(`${label}: InChIKey ${p.inchiKey} ≠ RDKit ${inchiKey}`);
      if (p.molecularFormula && !sameFormula(p.molecularFormula, formula)) {
        failures.push(`${label}: formula ${p.molecularFormula} ≠ structure ${formula}`);
      }
      if (p.molecularWeight !== undefined && Math.abs(amw - p.molecularWeight) > 0.1) {
        failures.push(`${label}: MW ${p.molecularWeight} ≠ structure ${amw.toFixed(2)}`);
      }
    } finally {
      mol.delete();
    }
  }

  // Route inputs: external substances must have a parseable, canonical SMILES
  // and a checksum-valid CAS. (buildRoutes also throws on an unknown product CAS.)
  const routes = buildRoutes(products, new Date('2026-07-01T00:00:00.000Z'));
  const externals = routes.flatMap((r) => r.inputs.filter((i) => !i.productId).map((i) => ({ route: r.name, input: i })));
  for (const { route, input } of externals) {
    const label = `Route “${route}” input ${input.externalName} (${input.externalCas ?? 'no CAS'})`;
    if (input.externalCas && !isValidCasChecksum(input.externalCas)) failures.push(`${label}: CAS check digit does not validate`);
    if (!input.externalSmiles) continue;
    const mol = rdkit.get_mol(input.externalSmiles);
    if (!mol) {
      failures.push(`${label}: SMILES does not parse — ${input.externalSmiles}`);
      continue;
    }
    const canonical = mol.get_smiles();
    mol.delete();
    if (canonical !== input.externalSmiles) failures.push(`${label}: not canonical — store ${canonical}`);
  }

  for (const extra of EXTRA_STRUCTURES) {
    const mol = rdkit.get_mol(extra.smiles);
    if (!mol) {
      failures.push(`${extra.name}: SMILES does not parse — ${extra.smiles}`);
      continue;
    }
    try {
      const formula = formatHill(countMolJson(mol.get_json()));
      const { amw } = JSON.parse(mol.get_descriptors()) as { amw: number };
      if (formula !== extra.formula) failures.push(`${extra.name}: formula ${extra.formula} ≠ structure ${formula}`);
      if (Math.abs(amw - extra.molecularWeight) > 0.01) {
        failures.push(`${extra.name}: MW ${extra.molecularWeight} ≠ structure ${amw.toFixed(2)}`);
      }
    } finally {
      mol.delete();
    }
  }
  for (const text of REFUSED_AS_STRUCTURE) {
    // Search-pattern syntax, or an atom with no element (dummy atoms). The server refuses both when storing.
    const mol = rdkit.get_mol(text);
    const dummies = mol && mol.is_valid() ? analyseMolJson(mol.get_json()).dummies : 0;
    mol?.delete();
    if (!hasSmartsSyntax(text) && dummies === 0) failures.push(`${text}: accepted as a structure, but it has no fixed formula`);
  }

  const checked = products.length - withoutStructure.length;
  console.log(
    `Checked ${checked} product structures, ${externals.length} route inputs across ${routes.length} routes, ` +
      `${EXTRA_STRUCTURES.length} isotope and element structures and ${REFUSED_AS_STRUCTURE.length} refused patterns (RDKit ${rdkit.version()}).`,
  );
  if (withoutStructure.length) {
    console.log(`No structure recorded (${withoutStructure.length}): ${withoutStructure.join('; ')}`);
  }
  if (failures.length) {
    console.error(`\n✗ ${failures.length} problem(s):\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('✓ All structures agree with their formula, weight and InChIKey; route inputs are canonical with valid CAS numbers.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
