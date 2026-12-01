import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileHoldsReaction, inspectDrawing, molfileRecordCount, startReadAs } from '../src/lib/drawing';

/* What the structure editor reads from a file or a pattern before Ketcher sees it (src/lib/drawing.ts). */

const MOL_RECORD = '\n  test\n\n  1  0  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\nM  END\n';

function ket(atoms: Array<Record<string, unknown>>, extraNodes: Array<Record<string, unknown>> = []): string {
  const doc: Record<string, unknown> = {
    root: { nodes: [{ $ref: 'mol0' }, ...extraNodes] },
    ket_version: '2.0.0',
    mol0: { type: 'molecule', atoms: atoms.map((a, i) => ({ ...a, location: [i, 0, 0] })), bonds: [] },
  };
  return JSON.stringify(doc);
}

describe('fileHoldsReaction', () => {
  it('refuses an MDL reaction file, whatever the molecules in it', () => {
    assert.equal(fileHoldsReaction('$RXN V2000\n\n      RDKit\n\n  2  1  0\n$MOL\n'), true);
  });

  it('reads a reaction SMILES line as a reaction, and a molecule as a molecule', () => {
    assert.equal(fileHoldsReaction('CC(=O)O.OCC>>CC(=O)OCC\n'), true);
    assert.equal(fileHoldsReaction('CCO\n'), false);
    assert.equal(fileHoldsReaction(MOL_RECORD), false);
  });

  it('does not mistake a molfile title with > in it for a reaction', () => {
    assert.equal(fileHoldsReaction('A>B>C\n' + MOL_RECORD), false);
  });

  it('finds the reaction scheme in a CDXML file', () => {
    assert.equal(fileHoldsReaction('<?xml version="1.0"?><CDXML><page><scheme><step/></scheme></page></CDXML>'), true);
    assert.equal(fileHoldsReaction('<?xml version="1.0"?><CDXML><page><fragment/></page></CDXML>'), false);
  });

  it('finds an arrow in a KET document', () => {
    assert.equal(fileHoldsReaction(ket([{ label: 'C' }], [{ type: 'arrow', data: { mode: 'open-angle', pos: [] } }])), true);
    assert.equal(fileHoldsReaction(ket([{ label: 'C' }])), false);
  });
});

describe('molfileRecordCount', () => {
  it('counts the records of an SDF file', () => {
    assert.equal(molfileRecordCount(MOL_RECORD), 1);
    assert.equal(molfileRecordCount(MOL_RECORD + '$$$$\n' + MOL_RECORD), 2);
  });

  it('counts a truncated molfile and non-molfile text as one record', () => {
    assert.equal(molfileRecordCount('\n  x\n\n  1  0  0  0  0  0  0  0  0  0999 V2000\n'), 1);
    assert.equal(molfileRecordCount('CCO\nCCN\n'), 1);
  });
});

describe('startReadAs', () => {
  it('reads a query pattern as SMARTS only when a query is wanted', () => {
    assert.equal(startReadAs('[#6]~[#6;a]', true), 'smarts');
    assert.equal(startReadAs('[#6]~[#6;a]', false), 'smiles');
    assert.equal(startReadAs('c1ccccc1O', true), 'smiles');
  });
});

describe('inspectDrawing non-molecule content', () => {
  it('names an image, a shape and a text label as content a stored molecule cannot hold', () => {
    const report = inspectDrawing(
      ket([{ label: 'C' }], [
        { type: 'image', data: { format: 'png' } },
        { type: 'simpleObject', data: { mode: 'ellipse' } },
        { type: 'text', data: {} },
      ]),
    );
    assert.deepEqual(report.nonMolecule, ['an image', 'a shape', 'a text label']);
    assert.equal(report.atomCount, 1);
  });
});
