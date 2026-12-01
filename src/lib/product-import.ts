import { APPLICATIONS, CATEGORIES } from '@/data/masters';
import { PRODUCT_STATUSES, type ProductStatus } from './types';

/* ════════════════════════════════════════════════════════════════════
   Bulk product import: the CSV columns, the downloadable template and
   the mapping from one CSV row to a product input. Pure (no server or
   browser APIs), so the import dialog and the import route read the same
   columns. The checks that need the server (structure, CAS already in
   use) live in the route.
   ════════════════════════════════════════════════════════════════════ */

/**
 * Most rows one import accepts. The whole file is one request that imports all or nothing.
 * 500 rows fits the 256 KB body cap at normal row sizes; a file with very long descriptions can
 * exceed the cap, and the server then refuses it with a 413.
 */
export const MAX_IMPORT_ROWS = 500;

export const IMPORT_COLUMNS = [
  'Product Name',
  'Short name',
  'CAS Number',
  'Molecular Formula',
  'SMILES',
  'Application',
  'Category',
  'Status',
  'Description',
] as const;

/** The example row, keyed by column so the template cannot drift from its headers. */
const EXAMPLE_ROW: Record<(typeof IMPORT_COLUMNS)[number], string> = {
  'Product Name': 'Sodium borohydride',
  'Short name': 'SBH',
  'CAS Number': '16940-66-2',
  'Molecular Formula': 'NaBH4',
  SMILES: '[Na+].[BH4-]',
  Application: 'API Intermediate',
  Category: 'Reagent',
  Status: 'Commercial',
  Description: 'Selective reducing agent',
};

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** The template file: the headers and one example row that imports cleanly. */
export function importTemplateCsv(): string {
  const header = IMPORT_COLUMNS.map(csvCell).join(',');
  const example = IMPORT_COLUMNS.map((column) => csvCell(EXAMPLE_ROW[column])).join(',');
  return `${header}\n${example}\n`;
}

export type ImportRecord = Record<string, string>;

/** The fields one CSV row gives a product create, before the schema and server checks. */
export interface MappedImportRow {
  input: {
    name: string;
    shortName?: string;
    casNumber: string;
    molecularFormula?: string;
    smiles?: string;
    applicationId: string;
    categoryId: string;
    status: ProductStatus;
    description?: string;
  };
  /** Master values that did not match, keyed by the input field they leave blank. */
  masterIssues: Array<{ field: 'applicationId' | 'categoryId' | 'status'; message: string }>;
}

/**
 * Reads one CSV row. Application, category and status are matched to the
 * master lists ignoring case; a blank Status means Development.
 */
export function importRowFromRecord(record: ImportRecord): MappedImportRow {
  const masterIssues: MappedImportRow['masterIssues'] = [];

  const applicationText = (record['Application'] ?? '').trim();
  const application = APPLICATIONS.find((a) => a.name.toLowerCase() === applicationText.toLowerCase());
  if (!application) {
    masterIssues.push({
      field: 'applicationId',
      message: applicationText ? `Unknown application "${applicationText}"` : 'Application is required',
    });
  }

  const categoryText = (record['Category'] ?? '').trim();
  const category = CATEGORIES.find((c) => c.name.toLowerCase() === categoryText.toLowerCase());
  if (!category) {
    masterIssues.push({
      field: 'categoryId',
      message: categoryText ? `Unknown category "${categoryText}"` : 'Category is required',
    });
  }

  const statusText = (record['Status'] ?? '').trim();
  const status = statusText
    ? PRODUCT_STATUSES.find((s) => s.toLowerCase() === statusText.toLowerCase())
    : 'Development';
  if (!status) masterIssues.push({ field: 'status', message: `Unknown status "${statusText}"` });

  return {
    input: {
      name: (record['Product Name'] ?? record['name'] ?? '').trim(),
      casNumber: (record['CAS Number'] ?? record['cas'] ?? '').trim(),
      molecularFormula: (record['Molecular Formula'] ?? '').trim() || undefined,
      shortName: (record['Short name'] ?? '').trim() || undefined,
      smiles: (record['SMILES'] ?? record['smiles'] ?? '').trim() || undefined,
      applicationId: application?.id ?? '',
      categoryId: category?.id ?? '',
      status: status ?? 'Development',
      description: (record['Description'] ?? '').trim() || undefined,
    },
    masterIssues,
  };
}
