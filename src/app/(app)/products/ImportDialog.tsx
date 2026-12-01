'use client';

import { CheckCircle2, FileSpreadsheet, TriangleAlert, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Dialog } from '@/components/vbds';
import { parseCsv } from '@/lib/export';
import { IMPORT_COLUMNS, importTemplateCsv, MAX_IMPORT_ROWS, type ImportRecord } from '@/lib/product-import';

/* ════════════════════════════════════════════════════════════════════
   Bulk import.

   Accepts CSV (including "Save as CSV" from Excel). The server checks
   every row first, with the same schema and structure check as a single
   product, and the preview shows what it found. "Ready" means the server
   will accept the row. Import is all or nothing: while any row has an
   issue, nothing is written.
   ════════════════════════════════════════════════════════════════════ */

interface RowCheck {
  issues: string[];
}

/** The whole file goes in one request. A file whose text passes the body cap is refused with 413. */
const TOO_LARGE = 'This file is too large to check in one request. Split it into smaller files.';

/**
 * The first problem a failed request reports. The repository names a row by its index ("3.casNumber"),
 * so it is shown as the file's row number: the index plus 2, because the header is row 1.
 */
function firstProblem(error: { message: string; fields?: Record<string, string> } | undefined, fallback: string): string {
  const entry = error?.fields ? Object.entries(error.fields)[0] : undefined;
  if (!entry) return error?.message ?? fallback;
  const [path, message] = entry;
  const row = /^(\d+)\./.exec(path);
  return row ? `Row ${Number(row[1]) + 2}: ${message}` : message;
}

export function ImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [records, setRecords] = useState<ImportRecord[] | null>(null);
  const [checks, setChecks] = useState<RowCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);

  const issueCount = checks?.filter((check) => check.issues.length > 0).length ?? 0;
  const readyCount = checks ? checks.length - issueCount : 0;

  function reset() {
    setRecords(null);
    setChecks(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function checkRecords(rows: ImportRecord[]) {
    setChecking(true);
    try {
      const response = await fetch('/api/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: rows, commit: false }),
      });
      const body = (await response.json()) as { data?: { rows: RowCheck[] }; error?: { message: string } };
      if (!response.ok || !body.data) {
        throw new Error(response.status === 413 ? TOO_LARGE : (body.error?.message ?? 'Could not check the file'));
      }
      setChecks(body.data.rows);
    } catch (error) {
      reset();
      toast.error(error instanceof Error ? error.message : 'Could not check the file');
    } finally {
      setChecking(false);
    }
  }

  async function handleFile(file: File) {
    const rows = parseCsv(await file.text());

    if (rows.length === 0) {
      toast.error('That file has no data rows.');
      return;
    }
    if (rows.length > MAX_IMPORT_ROWS) {
      toast.error(
        `Import up to ${MAX_IMPORT_ROWS} rows at a time, so the whole file is checked before anything is written. This file has ${rows.length}; split it into smaller files.`,
      );
      return;
    }

    setRecords(rows);
    setChecks(null);
    await checkRecords(rows);
  }

  async function runImport() {
    if (!records) return;
    setImporting(true);
    try {
      const response = await fetch('/api/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records, commit: true }),
      });
      const body = (await response.json()) as {
        data?: { created: number };
        error?: { message: string; rows?: RowCheck[]; fields?: Record<string, string> };
      };

      if (response.ok) {
        const count = body.data?.created ?? 0;
        toast.success(`Imported ${count} ${count === 1 ? 'product' : 'products'}`);
        reset();
        onOpenChange(false);
        onImported();
        return;
      }

      if (body.error?.rows) setChecks(body.error.rows);
      // A 500 can mean some rows were saved before the failure, so refresh the list either way.
      if (response.status === 500) onImported();
      toast.error(response.status === 413 ? TOO_LARGE : firstProblem(body.error, 'The import did not run'));
    } catch {
      toast.error('Something went wrong. Please try again.');
    } finally {
      setImporting(false);
    }
  }

  function downloadTemplate() {
    const blob = new Blob([importTemplateCsv()], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'astra-product-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const canImport = checks !== null && issueCount === 0 && !checking && !importing;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      size="lg"
      icon={<Upload size={18} />}
      title="Import products"
      description="Upload a CSV. Every row is checked before anything is written, including its structure and CAS number. If any row fails, nothing is imported."
      hideActions
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--vbds-space-16)' }}>
        {!records ? (
          <>
            <label className="astra-dropzone">
              <FileSpreadsheet size={26} style={{ color: 'var(--vbds-text-tertiary)' }} aria-hidden="true" />
              <span className="astra-dropzone__title">Choose a CSV file</span>
              <span className="astra-dropzone__hint">Columns: {IMPORT_COLUMNS.join(' · ')}</span>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                className="astra-sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Button variant="text" size="sm" onClick={downloadTemplate}>
                Download template
              </Button>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 'var(--vbds-space-8)', alignItems: 'center' }}>
              {checking || !checks ? (
                <Badge dot>Checking {records.length} {records.length === 1 ? 'row' : 'rows'}…</Badge>
              ) : (
                <>
                  <Badge tone="success" dot>
                    {readyCount} ready
                  </Badge>
                  {issueCount > 0 && (
                    <Badge tone="danger" dot>
                      {issueCount} with errors
                    </Badge>
                  )}
                </>
              )}
            </div>

            <div style={{ maxHeight: 320, overflow: 'auto', border: '1px solid var(--vbds-border)', borderRadius: 'var(--vbds-radius-sm)' }}>
              <table className="astra-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }} aria-label="Row status" />
                    <th>Product</th>
                    <th>CAS</th>
                    <th>Status</th>
                    <th>Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record, index) => {
                    const name = (record['Product Name'] ?? record['name'] ?? '').trim();
                    const cas = (record['CAS Number'] ?? record['cas'] ?? '').trim();
                    const status = (record['Status'] ?? '').trim() || 'Development';
                    const issues = checks?.[index]?.issues ?? [];
                    return (
                      <tr key={index}>
                        <td>
                          {checks && issues.length === 0 && (
                            <CheckCircle2 size={14} style={{ color: 'var(--vbds-success)' }} aria-label="Ready" />
                          )}
                          {checks && issues.length > 0 && (
                            <TriangleAlert size={14} style={{ color: 'var(--vbds-danger)' }} aria-label="Not ready" />
                          )}
                        </td>
                        <td title={name}>{name || '—'}</td>
                        <td className="astra-table__mono">{cas || '—'}</td>
                        <td>{status}</td>
                        <td style={{ color: 'var(--vbds-danger)' }} title={issues.join('; ')}>
                          {issues.join('; ') || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {issueCount > 0 && (
              <p style={{ color: 'var(--vbds-text-secondary)', fontSize: 'var(--vbds-caption-size)' }}>
                Nothing is imported until every row is ready. Fix the rows marked above in the file, then choose it again.
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--vbds-space-8)' }}>
              <Button variant="ghost" onClick={reset} disabled={checking || importing}>
                Choose another file
              </Button>
              <Button onClick={() => void runImport()} loading={importing} disabled={!canImport}>
                {issueCount > 0
                  ? `Fix ${issueCount} ${issueCount === 1 ? 'row' : 'rows'} to import`
                  : `Import ${readyCount} ${readyCount === 1 ? 'product' : 'products'}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
