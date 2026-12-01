import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZodError } from 'zod';
import { loadMemory } from './support/repo';
import { isValidCasChecksum } from '../src/lib/validation';

/* Write rules of the in-memory adapter (decisions D7 to D10, D8). The PostgreSQL adapter runs
   the same rules through ../src/server/repo/rules; it cannot run here, so it is checked by reading. */

const ACTOR = { id: 'usr-001', name: 'Ananya Iyer' };
const CANDIDATE_CAS = [
  '64-17-5', '67-56-1', '7732-18-5', '71-43-2', '75-09-2', '67-64-1', '110-54-3', '78-93-3',
  '141-78-6', '109-99-9', '60-29-7', '64-19-7', '108-88-3', '75-07-0',
];

/** A valid CAS number that no live product holds yet, and that is not in `exclude`. */
async function freshCas(
  repo: { allProducts(): Promise<Array<{ casNumber: string }>> },
  exclude: string[] = [],
): Promise<string> {
  const used = new Set([...(await repo.allProducts()).map((p) => p.casNumber), ...exclude]);
  const cas = CANDIDATE_CAS.find((c) => isValidCasChecksum(c) && !used.has(c));
  assert.ok(cas, 'no unused CAS candidate');
  return cas;
}

function productInput(name: string, casNumber: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    casNumber,
    applicationId: 'app-pharma-agro',
    categoryId: 'cat-intermediate',
    status: 'Development' as const,
    ...extra,
  };
}

function companyInput(name: string, locationId = 'loc-bangalore') {
  return { name, locationId, chemicalStaff: 10, phdCount: 1, established: 1990 };
}

/** A matcher for a 422 that names one field. */
function fieldError(path: string) {
  return (error: unknown) =>
    error instanceof ZodError && error.issues.some((issue) => issue.path.join('.') === path);
}

test('products with the same name get distinct slugs, and each slug opens its own product', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const a = await repo.createProduct(productInput('Test Acetone Alpha', await freshCas(repo)), ACTOR);
  const b = await repo.createProduct(productInput('Test Acetone Alpha', await freshCas(repo)), ACTOR);

  assert.equal(a.slug, 'test-acetone-alpha');
  assert.equal(b.slug, 'test-acetone-alpha-2');
  assert.equal((await repo.getProduct(a.slug))?.id, a.id);
  assert.equal((await repo.getProduct(b.slug))?.id, b.id);
});

test('a soft-deleted product keeps its slug and its CAS number can be reused', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const cas = await freshCas(repo);
  const a = await repo.createProduct(productInput('Test Phenol Beta', cas), ACTOR);
  await repo.deleteProducts([a.id], ACTOR);

  const b = await repo.createProduct(productInput('Test Phenol Beta', cas), ACTOR);
  assert.equal(b.slug, 'test-phenol-beta-2', 'the deleted row still holds its slug');
  assert.equal(await repo.getProduct(a.slug), null, 'the deleted product is not reachable');
});

test('renaming a product keeps its slug', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const a = await repo.createProduct(productInput('Test Benzyl Gamma', await freshCas(repo)), ACTOR);
  const renamed = await repo.updateProduct(a.id, { name: 'Test Benzyl Gamma Renamed' }, ACTOR);
  assert.equal(renamed?.slug, a.slug);
  assert.equal(renamed?.name, 'Test Benzyl Gamma Renamed');
});

test('companies with the same name get distinct slugs', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const a = await repo.createCompany(companyInput('Test Works Delta'), ACTOR);
  const b = await repo.createCompany(companyInput('Test Works Delta'), ACTOR);
  assert.equal(b.slug, `${a.slug}-2`);
  assert.equal((await repo.getCompany(b.slug))?.id, b.id);
});

test('a copy is an ordinary create: the source CAS number is refused while the source is active (D9)', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const source = (await repo.getProduct('prd-001'))!;
  const suppliers = source.companies.map((c) => ({ companyId: c.id, productCodes: ['PR-COPY'] }));

  await assert.rejects(
    repo.createProduct(productInput(`${source.name} (copy)`, source.casNumber, { companies: suppliers }), ACTOR),
    fieldError('casNumber'),
  );
  const copy = await repo.createProduct(
    productInput(`${source.name} (copy)`, await freshCas(repo), { companies: suppliers }),
    ACTOR,
  );
  assert.notEqual(copy.slug, source.slug);
  assert.equal(copy.companies.length, source.companies.length, 'the copy keeps the live suppliers');
});

test('createProducts writes every row, in input order, when every row passes', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const first = await freshCas(repo);
  const second = await freshCas(repo, [first]);
  const rows = await repo.createProducts(
    [productInput('Test Batch Alpha', first), productInput('Test Batch Beta', second)],
    ACTOR,
  );
  assert.deepEqual(rows.map((r) => r.name), ['Test Batch Alpha', 'Test Batch Beta']);
  assert.equal((await repo.getProduct('test-batch-alpha'))?.id, rows[0]!.id);
  assert.equal((await repo.getProduct('test-batch-beta'))?.id, rows[1]!.id);
});

test('createProducts writes nothing when a row fails, and reports each failing row by its index', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const held = await freshCas(repo);
  await repo.createProduct(productInput('Test Already Held', held), ACTOR);
  const shared = await freshCas(repo, [held]);
  const before = (await repo.allProducts()).length;

  await assert.rejects(
    repo.createProducts(
      [
        productInput('Test Batch Gamma', shared),
        productInput('Test Batch Delta', shared), // same CAS as row 0, inside the batch
        productInput('Test Batch Epsilon', held), // CAS held by an active product
        productInput('Test Batch Zeta', shared, { applicationId: 'app-typo' }), // unknown application
      ],
      ACTOR,
    ),
    (error: unknown) =>
      error instanceof ZodError &&
      error.issues.some((i) => i.path.join('.') === '1.casNumber') &&
      error.issues.some((i) => i.path.join('.') === '2.casNumber') &&
      error.issues.some((i) => i.path.join('.') === '3.applicationId'),
  );
  assert.equal((await repo.allProducts()).length, before, 'a failing batch writes no row');
  assert.equal(await repo.getProduct('test-batch-gamma'), null);
});

test('rows with the same name in one batch get distinct slugs', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const first = await freshCas(repo);
  const second = await freshCas(repo, [first]);
  const rows = await repo.createProducts(
    [productInput('Test Twin', first), productInput('Test Twin', second)],
    ACTOR,
  );
  assert.deepEqual(rows.map((r) => r.slug), ['test-twin', 'test-twin-2']);
});

test('updateProducts counts only the rows whose stored values changed', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const pilot = await repo.createProduct(productInput('Test Already Pilot', await freshCas(repo), { status: 'Pilot' }), ACTOR);
  const development = await repo.createProduct(productInput('Test Still Development', await freshCas(repo)), ACTOR);

  const mixed = await repo.updateProducts([pilot.id, development.id], { status: 'Pilot' }, ACTOR);
  assert.deepEqual(mixed, { changed: 1 }, 'the row already at Pilot is not a change');
  assert.equal((await repo.getProduct(development.id))?.status, 'Pilot');

  const auditBefore = (await repo.listEntityAuditLogs(pilot.id, 100)).length;
  const none = await repo.updateProducts([pilot.id], { status: 'Pilot' }, ACTOR);
  assert.deepEqual(none, { changed: 0 });
  assert.equal((await repo.listEntityAuditLogs(pilot.id, 100)).length, auditBefore, 'an unchanged row is not audited');
});

test('an unknown application, category or supplier is a 422 on that field, and nothing is written', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const cas = await freshCas(repo);
  const supplier = (await repo.allCompanies())[0]!.id;
  const before = (await repo.allProducts()).length;

  await assert.rejects(repo.createProduct(productInput('Test Typo App', cas, { applicationId: 'app-typo' }), ACTOR), fieldError('applicationId'));
  await assert.rejects(repo.createProduct(productInput('Test Typo Cat', cas, { categoryId: 'cat-typo' }), ACTOR), fieldError('categoryId'));
  await assert.rejects(
    repo.createProduct(productInput('Test Missing Supplier', cas, { companies: [{ companyId: 'cmp-missing', productCodes: ['X-1'] }] }), ACTOR),
    fieldError('companies.0.companyId'),
  );
  await assert.rejects(
    repo.createProduct(
      productInput('Test Twice Supplier', cas, {
        companies: [
          { companyId: supplier, productCodes: ['X-1'] },
          { companyId: supplier, productCodes: ['X-2'] },
        ],
      }),
      ACTOR,
    ),
    fieldError('companies.1.companyId'),
  );
  await assert.rejects(repo.updateProduct('prd-001', { applicationId: 'app-typo' }, ACTOR), fieldError('applicationId'));

  assert.equal((await repo.allProducts()).length, before);
});

test('an unknown location is a 422 on locationId on create and update; no placeholder location is stored', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  await assert.rejects(repo.createCompany(companyInput('Test Co Typo', 'loc-xyz'), ACTOR), fieldError('locationId'));

  const company = await repo.createCompany(companyInput('Test Co Epsilon'), ACTOR);
  await assert.rejects(repo.updateCompany(company.id, { locationId: 'loc-xyz' }, ACTOR), fieldError('locationId'));
  assert.equal((await repo.getCompany(company.id))?.locationName, 'Bangalore');

  const moved = await repo.updateCompany(company.id, { locationId: 'loc-hosur' }, ACTOR);
  assert.equal(moved?.locationId, 'loc-hosur');
  assert.equal(moved?.locationName, 'Hosur');
});

test('a CAS number held by an active product is a 422 on casNumber, on create and on update', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const cas = await freshCas(repo);
  const first = await repo.createProduct(productInput('Test CAS One', cas), ACTOR);
  await assert.rejects(repo.createProduct(productInput('Test CAS Two', cas), ACTOR), fieldError('casNumber'));

  const otherCas = CANDIDATE_CAS.find((c) => isValidCasChecksum(c) && c !== cas)!;
  const other = await repo.createProduct(productInput('Test CAS Three', otherCas), ACTOR);
  await assert.rejects(repo.updateProduct(other.id, { casNumber: cas }, ACTOR), fieldError('casNumber'));

  // A product keeps its own CAS number.
  const kept = await repo.updateProduct(first.id, { casNumber: cas, name: 'Test CAS One Renamed' }, ACTOR);
  assert.equal(kept?.casNumber, cas);
});

test('null clears description, molecular formula and molecular weight; an absent key leaves them (D7)', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const product = await repo.createProduct(
    productInput('Test Clear Zeta', await freshCas(repo), {
      description: 'A note',
      molecularFormula: 'C2H6O',
      molecularWeight: 46.07,
    }),
    ACTOR,
  );

  const cleared = await repo.updateProduct(
    product.id,
    { description: null, molecularFormula: null, molecularWeight: null },
    ACTOR,
  );
  assert.equal(cleared?.description, undefined);
  assert.equal(cleared?.molecularFormula, undefined);
  assert.equal(cleared?.molecularWeight, undefined);

  const withFormula = await repo.updateProduct(product.id, { molecularFormula: 'C3H8' }, ACTOR);
  assert.equal(withFormula?.molecularFormula, 'C3H8');
  const renamed = await repo.updateProduct(product.id, { name: 'Test Clear Zeta Two' }, ACTOR);
  assert.equal(renamed?.molecularFormula, 'C3H8', 'an absent key leaves the stored value alone');

  const entries = await repo.listEntityAuditLogs(product.id, 10);
  const clearing = entries.find((e) => e.changes?.description);
  assert.deepEqual(clearing?.changes?.description, { from: 'A note', to: null });
});

test('synonym edits and company field edits are audited with from and to values', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const product = await repo.createProduct(productInput('Test Synonym Eta', await freshCas(repo), { synonyms: ['alpha'] }), ACTOR);
  await repo.updateProduct(product.id, { synonyms: ['alpha', 'beta'] }, ACTOR);
  const synonymLog = (await repo.listEntityAuditLogs(product.id, 5)).find((e) => e.changes?.synonyms);
  assert.deepEqual(synonymLog?.changes?.synonyms, { from: ['alpha'], to: ['alpha', 'beta'] });

  const company = await repo.createCompany(companyInput('Test Capital Theta'), ACTOR);
  await repo.updateCompany(company.id, { capital: '$5M', chemicalStaff: 12 }, ACTOR);
  const companyLog = (await repo.listEntityAuditLogs(company.id, 5)).find((e) => e.changes?.capital);
  assert.deepEqual(companyLog?.changes?.capital, { from: null, to: '$5M' });
  assert.deepEqual(companyLog?.changes?.chemicalStaff, { from: 10, to: 12 });
});

test('a bulk update counts live products only, and a refused patch changes nothing', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  const cas1 = await freshCas(repo);
  const one = await repo.createProduct(productInput('Test Bulk One', cas1), ACTOR);
  const cas2 = await freshCas(repo);
  const two = await repo.createProduct(productInput('Test Bulk Two', cas2), ACTOR);
  const gone = await repo.createProduct(productInput('Test Bulk Gone', await freshCas(repo)), ACTOR);
  await repo.deleteProducts([gone.id], ACTOR);

  const result = await repo.updateProducts([one.id, two.id, gone.id, 'prd-does-not-exist'], { status: 'Pilot' }, ACTOR);
  assert.deepEqual(result, { changed: 2 });
  assert.equal((await repo.getProduct(one.id))?.status, 'Pilot');
  assert.equal((await repo.getProduct(two.id))?.status, 'Pilot');

  await assert.rejects(repo.updateProducts([one.id, two.id], { applicationId: 'app-typo' }, ACTOR), fieldError('applicationId'));
  assert.equal((await repo.getProduct(one.id))?.applicationId, 'app-pharma-agro');
});

test('listDocuments with no scope returns nothing; catalogueCounts excludes soft-deleted rows', async () => {
  const { repo, resetStore } = await loadMemory();
  resetStore();
  assert.deepEqual(await repo.listDocuments({}), []);

  const before = await repo.catalogueCounts();
  assert.equal(before.products, (await repo.allProducts()).length);
  assert.equal(before.companies, (await repo.allCompanies()).length);

  await repo.deleteProducts(['prd-001'], ACTOR);
  await repo.deleteCompanies([(await repo.allCompanies())[0]!.id], ACTOR);
  const after = await repo.catalogueCounts();
  assert.equal(after.products, before.products - 1);
  assert.equal(after.companies, before.companies - 1);
});
