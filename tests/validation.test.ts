import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ZodError } from 'zod';
import {
  bulkIdsSchema,
  companySchema,
  parseCompanyQuery,
  parseProductQuery,
  parseStructureQuery,
  productBasicsSchema,
  productCompanyLinkSchema,
  productUpdateSchema,
  signInSchema,
} from '../src/lib/validation';

const company = { name: 'Acme Co', locationId: 'loc-x', established: 1990, chemicalStaff: 10, phdCount: 2 };

const product = {
  name: 'Benzyl chloroformate',
  casNumber: '501-53-1',
  applicationId: 'app-pharma-agro',
  categoryId: 'cat-formulation',
  status: 'Commercial' as const,
};

/** The paths of every issue a failed parse reports, e.g. ['chemicalStaff']. */
function failedPaths(result: { success: boolean; error?: ZodError }): string[] {
  return result.success ? [] : (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

describe('company headcount', () => {
  it('refuses a blank, null or non-numeric headcount on create, never storing 0', () => {
    assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, chemicalStaff: '' })), ['chemicalStaff']);
    assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, chemicalStaff: null })), ['chemicalStaff']);
    assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, phdCount: 'many' })), ['phdCount']);
    assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, chemicalStaff: undefined })), ['chemicalStaff']);
  });

  it('still accepts a numeric string on create', () => {
    assert.equal(companySchema.parse({ ...company, chemicalStaff: '12' }).chemicalStaff, 12);
  });

  it('leaves an absent headcount alone on PATCH and refuses a cleared one', () => {
    assert.deepEqual(companySchema.partial().parse({}), {});
    assert.deepEqual(failedPaths(companySchema.partial().safeParse({ chemicalStaff: null })), ['chemicalStaff']);
    assert.deepEqual(failedPaths(companySchema.partial().safeParse({ phdCount: '' })), ['phdCount']);
  });
});

describe('company website', () => {
  it('accepts http and https addresses and an empty value', () => {
    for (const website of ['https://yamunapharmachem.example.in', 'http://example.com/a?b=1', '']) {
      assert.equal(companySchema.safeParse({ ...company, website }).success, true, website);
    }
  });

  it('refuses javascript:, data: and other non-web schemes', () => {
    for (const website of ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'ftp://example.com', 'example.com']) {
      assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, website })), ['website'], website);
    }
  });

  it('refuses a website over 500 characters', () => {
    const website = `https://example.com/${'a'.repeat(490)}`;
    assert.deepEqual(failedPaths(companySchema.safeParse({ ...company, website })), ['website']);
  });
});

describe('product PATCH', () => {
  it('clears description, formula and weight on null, and on an emptied field', () => {
    assert.deepEqual(productUpdateSchema.parse({ description: null }), { description: null });
    assert.deepEqual(productUpdateSchema.parse({ description: '' }), { description: null });
    assert.deepEqual(productUpdateSchema.parse({ molecularFormula: null }), { molecularFormula: null });
    assert.deepEqual(productUpdateSchema.parse({ molecularWeight: null }), { molecularWeight: null });
    assert.deepEqual(productUpdateSchema.parse({ molecularWeight: '' }), { molecularWeight: null });
  });

  it('leaves a field alone when its key is absent', () => {
    const parsed = productUpdateSchema.parse({ name: 'Renamed' });
    assert.deepEqual(parsed, { name: 'Renamed' });
    assert.equal('description' in parsed, false);
    assert.equal('molecularWeight' in parsed, false);
  });

  it('reads a numeric string weight and refuses a junk or out-of-range one', () => {
    assert.deepEqual(productUpdateSchema.parse({ molecularWeight: '170.59' }), { molecularWeight: 170.59 });
    assert.deepEqual(failedPaths(productUpdateSchema.safeParse({ molecularWeight: 'abc' })), ['molecularWeight']);
    assert.deepEqual(failedPaths(productUpdateSchema.safeParse({ molecularWeight: 0 })), ['molecularWeight']);
    assert.deepEqual(failedPaths(productUpdateSchema.safeParse({ molecularWeight: 100_000 })), ['molecularWeight']);
  });

  it('refuses companies and names the key', () => {
    const result = productUpdateSchema.safeParse({ name: 'Abc', companies: [] });
    assert.equal(result.success, false);
    assert.ok(result.error?.issues.some((issue) => issue.message.includes('companies')));
  });

  it('refuses a key the schema does not know', () => {
    assert.equal(productUpdateSchema.safeParse({ colour: 'blue' }).success, false);
  });
});

describe('input limits', () => {
  it('caps the product name at 200 and the description at 4000 characters', () => {
    assert.equal(productBasicsSchema.safeParse({ ...product, name: 'a'.repeat(200) }).success, true);
    assert.deepEqual(failedPaths(productBasicsSchema.safeParse({ ...product, name: 'a'.repeat(201) })), ['name']);
    assert.equal(productBasicsSchema.safeParse({ ...product, description: 'a'.repeat(4000) }).success, true);
    assert.deepEqual(
      failedPaths(productBasicsSchema.safeParse({ ...product, description: 'a'.repeat(4001) })),
      ['description'],
    );
  });

  it('caps the formula at 200 characters', () => {
    assert.equal(productBasicsSchema.safeParse({ ...product, molecularFormula: 'C'.repeat(200) }).success, true);
    assert.deepEqual(
      failedPaths(productBasicsSchema.safeParse({ ...product, molecularFormula: 'C'.repeat(201) })),
      ['molecularFormula'],
    );
  });

  it('trims a CAS number and refuses one longer than 20 characters', () => {
    assert.deepEqual(failedPaths(productBasicsSchema.safeParse({ ...product, casNumber: ` 501-53-1 ` })), []);
    const long = productBasicsSchema.safeParse({ ...product, casNumber: '5'.repeat(30) });
    assert.equal(long.success, false);
    assert.equal(long.error?.issues[0]?.message, 'Use the CAS format 000000-00-0');
    assert.ok(failedPaths(long).every((path) => path === 'casNumber'));
  });

  it('caps each synonym at 120 characters', () => {
    assert.equal(productBasicsSchema.safeParse({ ...product, synonyms: ['s'.repeat(120)] }).success, true);
    assert.deepEqual(
      failedPaths(productBasicsSchema.safeParse({ ...product, synonyms: ['s'.repeat(121)] })),
      ['synonyms.0'],
    );
  });

  it('caps product codes at 50 items of 60 characters each', () => {
    const link = (productCodes: string[]) => ({ companyId: 'cmp-001', productCodes });
    assert.equal(productCompanyLinkSchema.safeParse(link(Array.from({ length: 50 }, (_, i) => `P${i}`))).success, true);
    assert.equal(productCompanyLinkSchema.safeParse(link(Array.from({ length: 51 }, (_, i) => `P${i}`))).success, false);
    assert.equal(productCompanyLinkSchema.safeParse(link(['c'.repeat(61)])).success, false);
  });

  it('caps each bulk id at 64 characters and trims it', () => {
    assert.equal(bulkIdsSchema.safeParse({ ids: ['x'.repeat(65)] }).success, false);
    assert.deepEqual(bulkIdsSchema.parse({ ids: [' prd-001 '] }), { ids: ['prd-001'] });
  });

  it('caps the password at 256 characters and the email at 254', () => {
    assert.equal(signInSchema.safeParse({ email: 'a@example.com', password: 'p'.repeat(256) }).success, true);
    assert.equal(signInSchema.safeParse({ email: 'a@example.com', password: 'p'.repeat(257) }).success, false);
    assert.equal(signInSchema.safeParse({ email: `${'a'.repeat(250)}@example.com`, password: 'pw' }).success, false);
  });
});

describe('list sort keys', () => {
  it('accepts a product sort key the lists support, including companyCount', () => {
    assert.equal(parseProductQuery(new URLSearchParams('sort=companyCount&dir=desc')).sort, 'companyCount');
    assert.equal(parseProductQuery(new URLSearchParams('sort=casNumber')).sort, 'casNumber');
  });

  it('treats relevance, an empty value and no value as no sort', () => {
    assert.equal(parseProductQuery(new URLSearchParams('sort=relevance')).sort, undefined);
    assert.equal(parseProductQuery(new URLSearchParams('sort=')).sort, undefined);
    assert.equal(parseProductQuery(new URLSearchParams('')).sort, undefined);
    assert.equal(parseCompanyQuery(new URLSearchParams('sort=relevance')).sort, undefined);
  });

  it('refuses an unknown product sort key with an error on sort', () => {
    assert.throws(
      () => parseProductQuery(new URLSearchParams('sort=locationName')),
      (error: unknown) => error instanceof ZodError && failedPaths({ success: false, error }).join() === 'sort',
    );
  });

  it('accepts the company sort keys and refuses the rest', () => {
    assert.equal(parseCompanyQuery(new URLSearchParams('sort=chemicalStaff')).sort, 'chemicalStaff');
    assert.throws(() => parseCompanyQuery(new URLSearchParams('sort=locationName')), ZodError);
    assert.throws(() => parseCompanyQuery(new URLSearchParams('sort=companyCount')), ZodError);
  });
});

describe('structure search parameters', () => {
  it('treats an emptied threshold and limit as not set, so the defaults apply (not a 422)', () => {
    const query = parseStructureQuery(new URLSearchParams('mode=similarity&q=CCO&threshold=&limit='));
    assert.equal(query?.threshold, 0.5);
    assert.equal(query?.limit, 60);
  });

  it('keeps the bounds for a real value', () => {
    const query = parseStructureQuery(new URLSearchParams('mode=similarity&q=CCO&threshold=0.6&limit=10'));
    assert.equal(query?.threshold, 0.6);
    assert.equal(query?.limit, 10);
    assert.throws(() => parseStructureQuery(new URLSearchParams('mode=similarity&q=CCO&threshold=0.05')), ZodError);
  });
});
