import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import initRDKit from '@rdkit/rdkit';
import { analyseMolJson, countMolJson, elementSymbol, formatHill, hillKeys, parseFormula, sameFormula } from '../src/lib/formula';

const counts = (entries: Array<[string, number]>) => new Map(entries);

describe('element table', () => {
  it('names every atomic number 1–118 as RDKit does', async () => {
    const rdkit = await initRDKit();
    const symbols = new Set<string>();
    for (let z = 1; z <= 118; z += 1) {
      const symbol = elementSymbol(z);
      assert.ok(symbol, `no symbol for Z=${z}`);
      assert.ok(!symbols.has(symbol), `duplicate symbol ${symbol}`);
      symbols.add(symbol);

      const mol = rdkit.get_mol(`[${symbol}]`);
      assert.ok(mol && mol.is_valid(), `RDKit does not read [${symbol}]`);
      try {
        const atoms = (JSON.parse(mol.get_json()) as { molecules: Array<{ atoms: Array<{ z?: number }> }> }).molecules[0]!.atoms;
        assert.equal(atoms[0]!.z ?? 6, z, `${symbol} should have Z=${z}`);
        assert.equal(formatHill(countMolJson(mol.get_json())), symbol, `${symbol} formula`);
      } finally {
        mol.delete();
      }
    }
  });

  it('has no symbol for Z=0 (dummy atoms) or Z=119', () => {
    assert.equal(elementSymbol(0), undefined);
    assert.equal(elementSymbol(119), undefined);
  });

  it('reads actinides and the heaviest elements by symbol', () => {
    assert.equal(elementSymbol(92), 'U');
    assert.equal(elementSymbol(90), 'Th');
    assert.equal(elementSymbol(87), 'Fr');
    assert.equal(elementSymbol(118), 'Og');
  });
});

describe('isotopes in formulas', () => {
  it('counts deuterium as D and tritium as T, apart from H', () => {
    assert.equal(formatHill(counts([['C', 1], ['H', 1], ['D', 3]])), 'CHD3');
    assert.equal(formatHill(counts([['C', 1], ['H', 3], ['D', 1]])), 'CH3D');
    assert.equal(formatHill(counts([['C', 1], ['D', 4]])), 'CD4');
    assert.equal(formatHill(counts([['C', 6], ['D', 6]])), 'C6D6');
    assert.equal(formatHill(counts([['C', 1], ['Cl', 3], ['D', 1]])), 'CDCl3');
    assert.equal(formatHill(counts([['Br', 3], ['C', 1], ['D', 1]])), 'CDBr3');
    assert.equal(formatHill(counts([['D', 2], ['O', 1]])), 'D2O');
    assert.equal(formatHill(counts([['C', 1], ['T', 4]])), 'CT4');
  });

  it('writes labelled isotopes first, with their mass number', () => {
    assert.equal(formatHill(counts([['13C', 1], ['C', 1], ['H', 6], ['O', 1]])), '13CCH6O');
    assert.equal(formatHill(counts([['13C', 2], ['H', 6]])), '13C2H6');
    assert.equal(formatHill(counts([['15N', 1], ['H', 3]])), '15NH3');
  });

  it('round-trips the formulas it writes', () => {
    for (const formula of ['CD4', 'C6D6', 'CHD3', 'CDCl3', '13CCH6O', '15NH3', 'D2O', 'C2H3DO2']) {
      assert.equal(formatHill(parseFormula(formula)!), formula);
    }
  });

  it('reads 2H as deuterium when written with its mass number', () => {
    assert.deepEqual(parseFormula('2H2O'), counts([['D', 2], ['O', 1]]));
    assert.equal(formatHill(parseFormula('2H2O')!), 'D2O');
  });

  it('counts the atoms of an isotopically labelled structure from RDKit', async () => {
    const rdkit = await initRDKit();
    const formulaOf = (smiles: string) => {
      const mol = rdkit.get_mol(smiles);
      assert.ok(mol && mol.is_valid(), smiles);
      try {
        return formatHill(countMolJson(mol.get_json()));
      } finally {
        mol.delete();
      }
    };
    assert.equal(formulaOf('[2H]C([2H])([2H])[2H]'), 'CD4');
    assert.equal(formulaOf('[2H]c1c([2H])c([2H])c([2H])c([2H])c1[2H]'), 'C6D6');
    assert.equal(formulaOf('[13CH3]CO'), '13CCH6O');
    assert.equal(formulaOf('C[2H]'), 'CH3D');
  });
});

describe('dummy atoms', () => {
  it('are counted apart from the elements', async () => {
    const rdkit = await initRDKit();
    const mol = rdkit.get_mol('*CC*');
    assert.ok(mol);
    try {
      const { counts: atoms, dummies } = analyseMolJson(mol.get_json());
      assert.equal(dummies, 2);
      assert.deepEqual([...atoms], [['C', 2], ['H', 4]]);
    } finally {
      mol.delete();
    }
  });
});

describe('written formulas', () => {
  it('parse seed-style hydrates and salts', () => {
    assert.equal(formatHill(parseFormula('C6H5N3O·H2O')!), 'C6H7N3O2');
    assert.equal(formatHill(parseFormula('CuSO4·5H2O')!), 'CuH10O9S');
    assert.equal(formatHill(parseFormula('SOCl2')!), 'Cl2OS');
  });

  it('refuse what they cannot read', () => {
    assert.equal(parseFormula(''), null);
    assert.equal(parseFormula('C6H5(H2O)'), null);
    assert.equal(parseFormula('C6H5+'), null);
    assert.equal(parseFormula('13D'), null);
  });

  it('compare by element counts', () => {
    assert.ok(sameFormula('SOCl2', 'Cl2OS'));
    assert.ok(sameFormula('C6H5N3O·H2O', 'C6H7N3O2'));
    assert.ok(!sameFormula('C6D6', 'C6H6'));
  });

  it('put carbon first, hydrogen second, then the rest alphabetically; no carbon means alphabetical', () => {
    assert.deepEqual(hillKeys(counts([['O', 1], ['Cl', 1], ['C', 1], ['H', 4]])), ['C', 'H', 'Cl', 'O']);
    assert.deepEqual(hillKeys(counts([['O', 2], ['U', 1]])), ['O', 'U']);
    assert.deepEqual(hillKeys(counts([['O', 1], ['H', 2]])), ['H', 'O']);
  });
});
