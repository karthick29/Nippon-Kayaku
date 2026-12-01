import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import initRDKit from '@rdkit/rdkit';
import { buildProducts } from '../src/data/products';

/* The chemistry service imports 'server-only', which throws outside Next.js by design.
   These tests load it directly, so that one import resolves to an empty module. */
const STUB = path.join(__dirname, 'support', 'server-only-stub.js');
const loader = Module as unknown as { _resolveFilename: (...args: unknown[]) => string };
const resolveFilename = loader._resolveFilename;
loader._resolveFilename = function (request: unknown, ...rest: unknown[]) {
  return request === 'server-only' ? STUB : resolveFilename.call(this, request, ...rest);
};
/* These two must load after the hook above is installed, and a static import would be hoisted above it. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const chem = require('../src/server/chem/rdkit') as typeof import('../src/server/chem/rdkit');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const search = require('../src/server/chem/structure-search') as typeof import('../src/server/chem/structure-search');

const NO_FORMULA_PATTERN = 'A search pattern has no fixed formula — properties apply to specific molecules.';
const NO_FORMULA_DUMMY = 'R-group placeholders: no fixed formula';

describe('stored structures', () => {
  it('describe isotopically labelled molecules with their formula and weight', async () => {
    const cd4 = await chem.describeStructure('[2H]C([2H])([2H])[2H]');
    assert.equal(cd4?.formula, 'CD4');
    assert.equal(cd4?.molecularWeight, 20.07);

    const d6 = await chem.describeStructure('[2H]c1c([2H])c([2H])c([2H])c([2H])c1[2H]');
    assert.equal(d6?.formula, 'C6D6');
    assert.equal(d6?.molecularWeight, 84.15);

    const labelled = await chem.describeStructure('[13CH3]CO');
    assert.equal(labelled?.formula, '13CCH6O');
  });

  it('canonicalise every seeded structure to itself', async () => {
    const seeded = buildProducts(() => '', () => '').filter((p) => p.smiles);
    assert.ok(seeded.length > 0);
    for (const product of seeded) {
      const info = await chem.describeStructure(product.smiles!);
      assert.ok(info, `${product.name} does not describe`);
      assert.equal(info.canonicalSmiles, product.smiles, `${product.name} is not canonical`);
    }
  });

  it('refuse search patterns, even where the SMILES reader accepts them', async () => {
    for (const pattern of ['C~C', 'c1ccccc1~*', '[#6]~[#6]', '[C,N]CO']) {
      assert.equal(await chem.describeStructure(pattern), null, pattern);
    }
  });

  it('refuse dummy atoms (R-group placeholders), which have no fixed formula', async () => {
    for (const placeholder of ['*CC*', '*CO', '[*:1]CC[*:2]']) {
      assert.equal(await chem.describeStructure(placeholder), null, placeholder);
    }
  });

  it('give the reason a text is refused', async () => {
    assert.equal(await chem.refusalFor('C~C'), 'Query patterns are not structures');
    assert.equal(await chem.refusalFor('*CC*'), 'R-group placeholders (*) are not structures');
    assert.equal(await chem.refusalFor('C(C'), 'Not a valid structure — check the SMILES string');
  });

  it('refuse unparseable and empty text', async () => {
    assert.equal(await chem.describeStructure('C(C'), null);
    assert.equal(await chem.describeStructure(''), null);
  });
});

describe('analysis', () => {
  it('returns no formula and nothing calculated for dummy atoms', async () => {
    const analysis = await chem.structureAnalysis('*CC*');
    assert.ok(analysis);
    assert.equal(analysis.formula, null);
    assert.equal(analysis.formulaNote, NO_FORMULA_DUMMY);
    assert.equal(analysis.molecularWeight, null);
    assert.equal(analysis.exactMass, null);
    assert.deepEqual(analysis.composition, []);
    assert.equal(await chem.structureProperties('*CC*'), null);
  });

  it('returns no formula for a search pattern, without parsing it', async () => {
    for (const pattern of ['C~C', '[#6;a]-[#6]', '[C,N]c1ccccc1']) {
      const analysis = await chem.structureAnalysis(pattern);
      assert.ok(analysis, pattern);
      assert.equal(analysis.formula, null, pattern);
      assert.equal(analysis.formulaNote, NO_FORMULA_PATTERN, pattern);
    }
  });

  it('calculates a fixed-formula molecule in full', async () => {
    const analysis = await chem.structureAnalysis('CCO');
    assert.ok(analysis && analysis.formula !== null);
    assert.equal(analysis.formula, 'C2H6O');
    assert.equal(analysis.formulaNote, null);
    assert.equal(analysis.molecularWeight, 46.07);
    assert.deepEqual(analysis.composition.map((c) => c.symbol), ['C', 'H', 'O']);
    const percent = analysis.composition.reduce((sum, c) => sum + c.percent, 0);
    assert.ok(Math.abs(percent - 100) < 0.05, `composition sums to ${percent}`);
  });

  it('weighs deuterium and tritium by their own masses', async () => {
    const analysis = await chem.structureAnalysis('[2H]C([2H])([2H])[2H]');
    assert.ok(analysis && analysis.formula !== null);
    assert.equal(analysis.formula, 'CD4');
    assert.equal(analysis.molecularWeight, 20.07);
    assert.deepEqual(analysis.composition.map((c) => c.symbol), ['C', 'D']);
    assert.equal(analysis.composition[0]!.percent, 59.85);
    assert.equal(analysis.composition[1]!.percent, 40.15);
  });

  it('gives labelled isotopes their own composition entries', async () => {
    const analysis = await chem.structureAnalysis('[13CH3]CO');
    assert.ok(analysis && analysis.formula !== null);
    assert.deepEqual(analysis.composition.map((c) => c.symbol), ['13C', 'C', 'H', 'O']);
  });
});

describe('checking a drawing', () => {
  it('refuses a search pattern where a molecule is required, and reads it where a pattern is allowed', async () => {
    assert.equal(await chem.checkStructure('C~C', false), null);
    assert.equal(await chem.checkStructure('[C,N]c1ccccc1', false), null);
    assert.deepEqual(await chem.checkStructure('C~C', true), { kind: 'SMARTS', structure: 'C~C' });
    assert.deepEqual(await chem.checkStructure('[C,N]c1ccccc1', true), { kind: 'SMARTS', structure: '[C,N]c1ccccc1' });
  });

  it('refuses dummy atoms where a molecule is required, and keeps them as wildcards where a pattern is allowed', async () => {
    assert.equal(await chem.checkStructure('*CC', false), null);
    assert.deepEqual(await chem.checkStructure('*CC', true), { kind: 'SMILES', structure: '*CC' });
  });

  it('canonicalises molecules and rejects what neither reader accepts', async () => {
    assert.deepEqual(await chem.checkStructure('OCC', false), { kind: 'SMILES', structure: 'CCO' });
    assert.equal(await chem.checkStructure('C(C', false), null);
    assert.equal(await chem.checkStructure('C(C', true), null);
    assert.equal(await chem.checkStructure('', true), null);
  });
});

describe('query molfile (SMARTS)', () => {
  it('returns a query molfile that keeps the atom list and the query bonds', async () => {
    const molfile = await chem.queryMolfileFor('[C,N]c1ccccc1');
    assert.ok(molfile);
    assert.match(molfile, /M {2}ALS/);
    assert.match(molfile, /M {2}END\s*$/);

    const rdkit = await initRDKit();
    const back = rdkit.get_mol(molfile);
    assert.ok(back && back.is_valid());
    try {
      assert.match(back.get_smarts(), /\[\\?#6,\\?#7\]/);
    } finally {
      back.delete();
    }
  });

  it('reads a plain SMILES as a query too', async () => {
    const molfile = await chem.queryMolfileFor('CCO');
    assert.ok(molfile && /V2000/.test(molfile));
  });

  it('returns null for text that is not a pattern, and for empty or oversized text', async () => {
    assert.equal(await chem.queryMolfileFor('[C,N'), null);
    assert.equal(await chem.queryMolfileFor('C(C'), null);
    assert.equal(await chem.queryMolfileFor(''), null);
    assert.equal(await chem.queryMolfileFor('C'.repeat(401)), null);
  });
});

describe('structure search', () => {
  const empty = async () => ({ rows: [], total: 0, page: 1, pageSize: 200, pageCount: 0 });

  it('runs a query after the candidate read, on whatever module is loaded then', async () => {
    const result = await search.runStructureSearch({ mode: 'substructure', query: 'c1ccccc1' }, async () => {
      // Another request discards the shared module while this one awaits the database.
      chem.recoverFromTrap(new RangeError('Maximum call stack size exceeded'));
      return { rows: [], total: 0, page: 1, pageSize: 200, pageCount: 0 };
    });
    assert.equal(result.total, 0);
    assert.equal(result.searched, 0);
  });

  it('retries once when a trap discards the module, and reports a second trap as too complex', async () => {
    let calls = 0;
    const once = async () => {
      calls += 1;
      if (calls === 1) throw new RangeError('Maximum call stack size exceeded');
      return empty();
    };
    const result = await search.runStructureSearch({ mode: 'substructure', query: 'CCO' }, once);
    assert.equal(calls, 2);
    assert.equal(result.total, 0);

    await assert.rejects(
      () => search.runStructureSearch({ mode: 'substructure', query: 'CCO' }, async () => {
        throw new RangeError('Maximum call stack size exceeded');
      }),
      (error: unknown) => (error as { issues?: Array<{ message: string }> }).issues?.[0]?.message === 'This structure is too complex to search for',
    );
  });
});

describe('depiction cache', () => {
  it('serves a repeat depiction of the same input from the cache, unchanged', async () => {
    const options = { width: 333, height: 150 };
    const start = chem.depictionCacheStats();
    const first = await chem.depictStructureCached('CCOC(=O)C', options);
    const afterFirst = chem.depictionCacheStats();
    const second = await chem.depictStructureCached('CCOC(=O)C', options);
    const afterSecond = chem.depictionCacheStats();

    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.ok(first.svg?.startsWith('<svg'));
    assert.equal(second.svg, first.svg);
    assert.equal(afterFirst.misses - start.misses, 1);
    assert.equal(afterSecond.hits - afterFirst.hits, 1);
    assert.equal(afterSecond.misses, afterFirst.misses);
  });

  it('never shares a drawing across sizes or highlights', async () => {
    const small = await chem.depictStructureCached('CCOC(=O)C', { width: 160, height: 120 });
    const large = await chem.depictStructureCached('CCOC(=O)C', { width: 320, height: 150 });
    const highlighted = await chem.depictStructureCached('CCOC(=O)C', { width: 160, height: 120, highlight: { atoms: [0, 1], bonds: [0] } });
    const other = await chem.depictStructureCached('CCOC(=O)C', { width: 160, height: 120, highlight: { atoms: [0], bonds: [] } });
    const repeat = await chem.depictStructureCached('CCOC(=O)C', { width: 160, height: 120, highlight: { atoms: [0, 1], bonds: [0] } });

    assert.equal(small.cached, false);
    assert.equal(large.cached, false);
    assert.equal(highlighted.cached, false);
    assert.equal(other.cached, false);
    assert.notEqual(large.svg, small.svg);
    assert.notEqual(highlighted.svg, small.svg);
    assert.notEqual(other.svg, highlighted.svg);
    assert.equal(repeat.cached, true);
    assert.equal(repeat.svg, highlighted.svg);
  });

  it('keeps failures out of the cache, so they are checked and refused every time', async () => {
    const start = chem.depictionCacheStats();
    assert.equal(await chem.depictStructure('C(C'), null);
    assert.equal(await chem.depictStructure('C(C'), null);
    const end = chem.depictionCacheStats();
    assert.equal(end.hits, start.hits);
    assert.equal(end.misses - start.misses, 2);
  });

  it('holds the cap, evicting the least recently used drawing', async () => {
    const { limit } = chem.depictionCacheStats();
    assert.equal(limit, 500);
    // Five hundred distinct sizes: the cache ends up holding exactly these.
    for (let width = 80; width < 80 + limit; width += 1) {
      await chem.depictStructure('CCO', { width, height: 180 });
    }
    assert.equal(chem.depictionCacheStats().entries, limit);

    // Using the oldest entry makes it the newest, so the next new drawing evicts the one after it.
    assert.equal((await chem.depictStructureCached('CCO', { width: 80, height: 180 })).cached, true);
    await chem.depictStructure('CCO', { width: 700, height: 180 });
    assert.equal(chem.depictionCacheStats().entries, limit);
    assert.equal((await chem.depictStructureCached('CCO', { width: 80, height: 180 })).cached, true);
    assert.equal((await chem.depictStructureCached('CCO', { width: 81, height: 180 })).cached, false);
  });
});
