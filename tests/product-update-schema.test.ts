import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { productUpdateSchema } from '../src/lib/validation';

/* PATCH /api/products/:id body rules (decisions D6 and D7). */

describe('productUpdateSchema', () => {
  it('refuses companies and names the key', () => {
    const result = productUpdateSchema.safeParse({ companies: [{ companyId: 'c1', productCodes: ['A'] }] });
    assert.equal(result.success, false);
    assert.match(result.error!.issues[0]!.message, /companies/);
  });

  it('reads null as clear for description, formula and weight', () => {
    const result = productUpdateSchema.safeParse({ description: null, molecularFormula: null, molecularWeight: null });
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { description: null, molecularFormula: null, molecularWeight: null });
  });

  it('reads an emptied field as clear too', () => {
    const result = productUpdateSchema.safeParse({ description: '', molecularFormula: '', molecularWeight: '' });
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { description: null, molecularFormula: null, molecularWeight: null });
  });

  it('leaves keys that were not sent out of the result', () => {
    const result = productUpdateSchema.safeParse({ name: 'Phenol' });
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { name: 'Phenol' });
  });

  it('refuses a weight that is not a number, or is out of range', () => {
    assert.equal(productUpdateSchema.safeParse({ molecularWeight: 'abc' }).success, false);
    assert.equal(productUpdateSchema.safeParse({ molecularWeight: 0 }).success, false);
    assert.equal(productUpdateSchema.safeParse({ molecularWeight: 100000 }).success, false);
  });

  it('accepts a weight sent as text', () => {
    const result = productUpdateSchema.safeParse({ molecularWeight: '94.11' });
    assert.equal(result.success, true);
    assert.deepEqual(result.data, { molecularWeight: 94.11 });
  });
});
