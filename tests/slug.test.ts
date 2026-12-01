import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, uniqueSlug } from '../src/lib/slug';

describe('slugify', () => {
  it('lower-cases a chemical name and hyphenates it', () => {
    assert.equal(slugify('Benzyl chloroformate (50% in toluene)'), 'benzyl-chloroformate-50-in-toluene');
  });

  it('folds accents to their base letters', () => {
    assert.equal(slugify('Crème brûlée'), 'creme-brulee');
  });

  it('takes the fallback when the name has no Latin letters', () => {
    assert.equal(slugify('日本化薬', 'product'), 'product');
    assert.equal(slugify('化合物', 'company'), 'company');
    assert.equal(slugify('   '), 'item');
  });

  it('never ends in a hyphen after the 90-character cut', () => {
    const slug = slugify(`${'a'.repeat(89)} b`);
    assert.equal(slug, 'a'.repeat(89));
  });
});

describe('uniqueSlug', () => {
  it('returns the base when nothing is taken', () => {
    assert.equal(uniqueSlug('phenol', () => false), 'phenol');
  });

  it('appends -2 when the base is taken', () => {
    const taken = new Set(['phenol']);
    assert.equal(uniqueSlug('phenol', (s) => taken.has(s)), 'phenol-2');
  });

  it('skips taken candidates', () => {
    const taken = new Set(['phenol', 'phenol-2']);
    assert.equal(uniqueSlug('phenol', (s) => taken.has(s)), 'phenol-3');
  });

  it('fills the first gap rather than counting on from the highest', () => {
    const taken = new Set(['phenol', 'phenol-3']);
    assert.equal(uniqueSlug('phenol', (s) => taken.has(s)), 'phenol-2');
  });
});
