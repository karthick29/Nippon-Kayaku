import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/lib/export';
import { IMPORT_COLUMNS, importRowFromRecord, importTemplateCsv } from '../src/lib/product-import';
import { productCreateSchema } from '../src/lib/validation';

/* Product import: the template and the row mapping (findings products-ui-05 and products-ui-07). */

describe('import template', () => {
  it('has one example value for every column, so the example cannot drift from the headers', () => {
    const [example, ...rest] = parseCsv(importTemplateCsv());
    assert.equal(rest.length, 0);
    assert.deepEqual(Object.keys(example!), [...IMPORT_COLUMNS]);
    for (const column of IMPORT_COLUMNS) assert.notEqual(example![column], '', `${column} is empty`);
  });

  it('example row maps to masters without issues and passes the create schema', () => {
    const [example] = parseCsv(importTemplateCsv());
    const row = importRowFromRecord(example!);
    assert.deepEqual(row.masterIssues, []);
    assert.equal(productCreateSchema.safeParse(row.input).success, true);
  });
});

describe('import row mapping', () => {
  const base = {
    'Product Name': 'Phenol',
    'CAS Number': '108-95-2',
    Application: 'API Intermediate',
    Category: 'Reagent',
    Status: 'Pilot',
  };

  it('treats a blank Status as Development', () => {
    const row = importRowFromRecord({ ...base, Status: '' });
    assert.equal(row.input.status, 'Development');
    assert.deepEqual(row.masterIssues, []);
  });

  it('reports an unknown application on applicationId', () => {
    const row = importRowFromRecord({ ...base, Application: 'Reagnt' });
    assert.deepEqual(row.masterIssues, [
      { field: 'applicationId', message: 'Unknown application "Reagnt"' },
    ]);
    assert.equal(row.input.applicationId, '');
  });

  it('reports a status that is not in the list', () => {
    const row = importRowFromRecord({ ...base, Status: 'Selective reducing agent' });
    assert.deepEqual(row.masterIssues, [{ field: 'status', message: 'Unknown status "Selective reducing agent"' }]);
  });

  it('matches application and category ignoring case', () => {
    const row = importRowFromRecord({ ...base, Application: 'api intermediate', Category: 'REAGENT' });
    assert.deepEqual(row.masterIssues, []);
  });
});
