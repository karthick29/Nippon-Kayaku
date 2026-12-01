import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changesQueryKind, resolveSort, snapThreshold, sortOptionValue } from '../src/components/search/search-options';
import { highlight } from '../src/lib/search-core';

describe('highlight', () => {
  it('marks the matched word in the original text when whitespace was doubled', () => {
    assert.deepEqual(highlight('Benzyl  chloroformate', 'chloroformate'), [
      { text: 'Benzyl  ', match: false },
      { text: 'chloroformate', match: true },
    ]);
  });

  it('is not shifted by leading whitespace', () => {
    assert.deepEqual(highlight('   Benzyl chloroformate', 'chloro'), [
      { text: '   Benzyl ', match: false },
      { text: 'chloro', match: true },
      { text: 'formate', match: false },
    ]);
  });

  it('matches through accents and case but returns the original characters', () => {
    assert.deepEqual(highlight('Ácido benzóico', 'acido'), [
      { text: 'Ácido', match: true },
      { text: ' benzóico', match: false },
    ]);
  });

  it('returns the text unmarked when nothing matches literally', () => {
    assert.deepEqual(highlight('Palladium', 'zzz'), [{ text: 'Palladium', match: false }]);
  });
});

describe('search sort', () => {
  it('takes the direction from the option, not from the URL', () => {
    assert.deepEqual(resolveSort(new URLSearchParams('sort=companyCount')), { sort: 'companyCount', dir: 'desc' });
    assert.deepEqual(resolveSort(new URLSearchParams('sort=companyCount&dir=asc')), {
      sort: 'companyCount',
      dir: 'desc',
    });
    assert.deepEqual(resolveSort(new URLSearchParams('sort=name')), { sort: 'name', dir: 'asc' });
  });

  it('treats relevance, unknown keys and no key as no sort', () => {
    assert.deepEqual(resolveSort(new URLSearchParams('sort=relevance')), {});
    assert.deepEqual(resolveSort(new URLSearchParams('sort=status')), {});
    assert.deepEqual(resolveSort(new URLSearchParams('')), {});
  });

  it('shows the option that is in effect in the select', () => {
    assert.equal(sortOptionValue(new URLSearchParams('sort=createdAt')), 'createdAt');
    assert.equal(sortOptionValue(new URLSearchParams('sort=status')), 'relevance');
    assert.equal(sortOptionValue(new URLSearchParams('')), 'relevance');
  });
});

describe('similarity threshold', () => {
  it('snaps to the nearest offered value', () => {
    assert.equal(snapThreshold('0.52'), 0.5);
    assert.equal(snapThreshold('0.58'), 0.6);
    assert.equal(snapThreshold('0.05'), 0.3);
    assert.equal(snapThreshold('2'), 0.8);
  });

  it('uses 0.5 when absent or unreadable', () => {
    assert.equal(snapThreshold(null), 0.5);
    assert.equal(snapThreshold(''), 0.5);
    assert.equal(snapThreshold('abc'), 0.5);
  });
});

describe('changing the search mode', () => {
  it('clears the query only between text and a structure mode', () => {
    assert.equal(changesQueryKind('text', 'substructure'), true);
    assert.equal(changesQueryKind('exact', 'text'), true);
    assert.equal(changesQueryKind('substructure', 'similarity'), false);
    assert.equal(changesQueryKind('text', 'text'), false);
  });
});
