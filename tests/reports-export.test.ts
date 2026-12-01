import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { escapeCsv, parseCsv, renderExcel, renderPdf, type ExportColumn } from '@/lib/export';
import { EXPORT_NEEDS_ROLE, exportAccess } from '@/app/(app)/reports/export-access';
import { everyRow } from '@/app/(app)/reports/every-row';
import type { Paginated } from '@/lib/types';

/** A fake repository list of `total` rows, paged like the real ones. */
function fakeList(total: number, pageSize: number, calls: number[]) {
  return async (page: number): Promise<Paginated<number>> => {
    calls.push(page);
    const start = (page - 1) * pageSize;
    const rows = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, i) => start + i);
    return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
  };
}

describe('report row walk (D4)', () => {
  it('reads every page of a list that spans several pages', async () => {
    const calls: number[] = [];
    const rows = await everyRow(fakeList(450, 200, calls));
    assert.equal(rows.length, 450);
    assert.deepEqual(rows.slice(0, 3), [0, 1, 2]);
    assert.equal(rows.at(-1), 449);
    assert.deepEqual(calls, [1, 2, 3]);
  });

  it('reads a single page, and an empty list, once', async () => {
    const calls: number[] = [];
    assert.equal((await everyRow(fakeList(200, 200, calls))).length, 200);
    assert.deepEqual(calls, [1]);

    calls.length = 0;
    assert.deepEqual(await everyRow(fakeList(0, 200, calls)), []);
    assert.deepEqual(calls, [1]);
  });
});

describe('report export access (D3)', () => {
  it('denies VIEWER and anonymous callers, with the visible reason', () => {
    assert.deepEqual(exportAccess('VIEWER'), { allowed: false, reason: EXPORT_NEEDS_ROLE });
    assert.deepEqual(exportAccess(undefined), { allowed: false, reason: EXPORT_NEEDS_ROLE });
    assert.equal(EXPORT_NEEDS_ROLE, 'Exporting needs the Analyst role or above');
  });

  it('allows ANALYST, MANAGER and ADMIN', () => {
    for (const role of ['ANALYST', 'MANAGER', 'ADMIN'] as const) {
      assert.deepEqual(exportAccess(role), { allowed: true, reason: null }, role);
    }
  });
});

describe('CSV import', () => {
  it('keeps a quote that appears mid-field literal, so the row stays aligned', () => {
    const rows = parseCsv('Name,Pack,Qty\r\nEthanol,5" drum,3\r\nPhenol,"a, b",2\r\n');
    assert.deepEqual(rows, [
      { Name: 'Ethanol', Pack: '5" drum', Qty: '3' },
      { Name: 'Phenol', Pack: 'a, b', Qty: '2' },
    ]);
  });

  it('still reads quoted fields with escaped quotes', () => {
    assert.deepEqual(parseCsv('Name\r\n"say ""hi"""\r\n'), [{ Name: 'say "hi"' }]);
  });

  it('round-trips formula-guarded values through export and import unchanged', () => {
    const values = [
      '-Ethanol',
      '=1+1',
      '+x',
      '@sum',
      '\tindented',
      "'-quoted",
      "''double",
      "'tis",
      'plain-value',
      '-a, "b"',
    ];
    const csv = ['Value', ...values.map((v) => escapeCsv(v))].join('\r\n');
    assert.deepEqual(
      parseCsv(csv).map((r) => r.Value),
      values,
    );
  });

  it('writes the guard apostrophe only on values that spreadsheets would evaluate', () => {
    assert.equal(escapeCsv('-Ethanol'), "'-Ethanol");
    assert.equal(escapeCsv("'-quoted"), "''-quoted");
    assert.equal(escapeCsv("'tis"), "'tis");
    assert.equal(escapeCsv('Ethanol-5'), 'Ethanol-5');
  });
});

interface Sample {
  name: string;
  createdAt: string | null;
  note: string;
}

const SAMPLE: Sample[] = Array.from({ length: 60 }, (_, i) => ({
  name: `Product ${i + 1}`,
  createdAt: i === 1 ? null : `2026-03-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
  note: 'A long descriptive note that takes up horizontal room in the table so that the export spans pages',
}));

const SAMPLE_COLUMNS: ExportColumn<Sample>[] = [
  { header: 'Name', accessor: (s) => s.name, width: 20 },
  { header: 'Note', accessor: (s) => s.note, width: 60 },
  { header: 'Created', accessor: (s) => s.createdAt?.slice(0, 10) ?? '', isoDate: (s) => s.createdAt, width: 14 },
];

describe('PDF export', () => {
  it('numbers each footer with the final page count', async () => {
    const doc = await renderPdf(SAMPLE, SAMPLE_COLUMNS, { title: 'Product Report', subtitle: 'ASTRA · Acme' });
    const pages = doc.getNumberOfPages();
    assert.ok(pages > 1, `expected several pages, got ${pages}`);

    const text = Buffer.from(doc.output('arraybuffer')).toString('latin1');
    for (let page = 1; page <= pages; page += 1) {
      assert.ok(text.includes(`Page ${page} of ${pages})`), `footer for page ${page} of ${pages} missing`);
    }
    assert.ok(!text.includes(`Page 1 of 1)`), 'footer still shows the running total');
  });
});

describe('Excel export', () => {
  it('writes dates as real date cells, and empty cells for missing dates', async () => {
    const bytes = await renderExcel(SAMPLE, SAMPLE_COLUMNS, 'Products');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.getWorksheet('Products');
    assert.ok(sheet, 'sheet exists');

    const first = sheet.getCell(2, 3);
    assert.equal(first.numFmt, 'yyyy-mm-dd');
    assert.ok(first.value instanceof Date, `expected a date, got ${String(first.value)}`);
    assert.equal((first.value as Date).toISOString().slice(0, 10), '2026-03-01');

    const missing = sheet.getCell(3, 3);
    assert.equal(missing.value, null);
  });

  it('keeps numeric and text columns unchanged', async () => {
    const bytes = await renderExcel(SAMPLE, SAMPLE_COLUMNS, 'Products');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.getWorksheet('Products')!;
    assert.equal(sheet.getCell(1, 1).value, 'Name');
    assert.equal(sheet.getCell(2, 1).value, 'Product 1');
  });
});
