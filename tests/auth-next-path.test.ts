import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNextPath } from '../src/server/next-path';

test('accepts same-origin paths', () => {
  assert.equal(safeNextPath('/products'), '/products');
  assert.equal(safeNextPath('/products/benzene-1'), '/products/benzene-1');
  assert.equal(safeNextPath('/search?q=benzene'), '/search?q=benzene');
});

test('refuses anything that could leave the site or loop back to sign-in', () => {
  const refused = [
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/ /evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'evil.example',
    '',
    ' /products',
    '/sign-in',
    '/sign-in?from=/products',
  ];
  for (const value of refused) {
    assert.equal(safeNextPath(value), null, `expected refusal for ${JSON.stringify(value)}`);
  }
});

test('refuses values that are not a single string', () => {
  assert.equal(safeNextPath(undefined), null);
  assert.equal(safeNextPath(null), null);
  assert.equal(safeNextPath(['/products']), null);
  assert.equal(safeNextPath(`/${'a'.repeat(600)}`), null);
});
