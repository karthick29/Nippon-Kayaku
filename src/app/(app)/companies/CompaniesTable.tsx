'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Eye, MoreHorizontal, Trash2 } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import type { CompanyRow, EquipmentMaster, Location, Role } from '@/lib/types';
import { DataTable } from '@/components/data-table/DataTable';
import { Avatar, Badge, Button, Dialog, IconButton, Menu, MenuItem, Select, Tooltip } from '@/components/vbds';
import { formatNumber, orDash } from '@/lib/format';
import { can } from '@/server/rbac';
import type { ExportColumn } from '@/lib/export';

export function CompaniesTable({
  companies,
  locations,
  equipment,
  role,
}: {
  companies: CompanyRow[];
  locations: Location[];
  equipment: EquipmentMaster[];
  role: Role;
}) {
  const router = useRouter();
  const [locationFilter, setLocationFilter] = useState('');
  /** `clear` empties the table's selection; it is set only for a bulk delete. */
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; label: string; clear?: () => void } | null>(null);
  const [busy, setBusy] = useState(false);

  const canDelete = can(role, 'company:delete');

  const rows = useMemo(
    () => companies.filter((c) => !locationFilter || c.locationId === locationFilter),
    [companies, locationFilter],
  );

  const columns = useMemo<ColumnDef<CompanyRow, unknown>[]>(
    () => [
      {
        id: 'sno',
        header: 'S.No',
        size: 60,
        enableSorting: false,
        cell: ({ row, table }) => {
          // Position on this page after the filter and sort, not the row's index in `data`.
          const { pageIndex, pageSize } = table.getState().pagination;
          const position = table.getRowModel().rows.findIndex((r) => r.id === row.id);
          return <span className="astra-table__num">{pageIndex * pageSize + position + 1}</span>;
        },
      },
      {
        accessorKey: 'name',
        header: 'Company Name',
        size: 260,
        cell: ({ row }) => (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Avatar name={row.original.name} size="sm" square />
            <Link href={`/companies/${row.original.slug}`} className="astra-table__link" title={row.original.name}>
              {row.original.name}
            </Link>
          </span>
        ),
      },
      { accessorKey: 'shortName', header: 'Short name', size: 140, cell: ({ row }) => row.original.shortName || '—' },
      { accessorKey: 'locationName', header: 'Location', size: 130 },
      {
        accessorKey: 'chemicalStaff',
        header: 'Chemical Staff',
        size: 120,
        cell: ({ getValue }) => <span className="astra-table__num">{formatNumber(Number(getValue()))}</span>,
      },
      {
        accessorKey: 'phdCount',
        header: 'PhD',
        size: 70,
        cell: ({ getValue }) => <span className="astra-table__num">{String(getValue())}</span>,
      },
      {
        accessorKey: 'established',
        header: 'Established',
        size: 100,
        cell: ({ getValue }) => <span className="astra-table__num">{String(getValue())}</span>,
      },
      {
        accessorKey: 'equipmentCount',
        header: 'Capabilities',
        size: 110,
        cell: ({ getValue }) => (
          <Badge tone="secondary" size="sm">
            {String(getValue())} / {equipment.length}
          </Badge>
        ),
      },
      {
        accessorKey: 'productCount',
        header: 'Products',
        size: 90,
        cell: ({ getValue }) => <span className="astra-table__num">{String(getValue())}</span>,
      },
      {
        accessorKey: 'strength',
        header: 'Strength',
        size: 280,
        cell: ({ getValue }) => {
          const text = orDash(getValue() as string);
          return (
            <Tooltip content={text}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
            </Tooltip>
          );
        },
      },
      {
        accessorKey: 'capital',
        header: 'Capital',
        size: 90,
        cell: ({ getValue }) => orDash(getValue() as string),
      },
      {
        id: 'actions',
        header: 'Actions',
        size: 80,
        enableSorting: false,
        enableResizing: false,
        cell: ({ row }) => (
          <Menu trigger={<IconButton size="sm" icon={<MoreHorizontal size={15} />} label="Row actions" />}>
            <MenuItem icon={<Eye size={14} />} onSelect={() => router.push(`/companies/${row.original.slug}`)}>
              View profile
            </MenuItem>
            {canDelete && (
              <MenuItem
                icon={<Trash2 size={14} />}
                danger
                onSelect={() => setConfirmDelete({ ids: [row.original.id], label: row.original.name })}
              >
                Delete
              </MenuItem>
            )}
          </Menu>
        ),
      },
    ],
    [canDelete, equipment.length, router],
  );

  const exportColumns: ExportColumn<CompanyRow>[] = useMemo(
    () => [
      { header: 'Company Name', accessor: (c) => c.name, width: 36 },
      { header: 'Short name', accessor: (c) => c.shortName ?? '', width: 22 },
      { header: 'Location', accessor: (c) => c.locationName, width: 16 },
      { header: 'Chemical Staff', accessor: (c) => c.chemicalStaff, width: 14 },
      { header: 'PhD', accessor: (c) => c.phdCount, width: 8 },
      { header: 'Established', accessor: (c) => c.established, width: 12 },
      { header: 'Capabilities', accessor: (c) => c.equipmentCount, width: 12 },
      { header: 'Products', accessor: (c) => c.productCount, width: 10 },
      { header: 'Strength', accessor: (c) => c.strength ?? '', width: 46 },
      { header: 'Capital', accessor: (c) => c.capital ?? '', width: 12 },
    ],
    [],
  );

  return (
    <>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(c) => c.id}
        searchPlaceholder="Search companies, cities, capabilities…"
        exportColumns={exportColumns}
        exportName="astra-companies"
        enableSelection={canDelete}
        stickyColumnId="name"
        emptyTitle="No companies match these filters"
        emptyDescription="Clear the location filter or widen the search."
        toolbar={
          <Select
            options={[
              { value: '', label: 'All locations' },
              ...locations.map((l) => ({ value: l.id, label: l.name })),
            ]}
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            aria-label="Filter by location"
            className="astra-toolbar-select"
          />
        }
        bulkActions={(ids, clear) =>
          canDelete ? (
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 size={13} />}
              onClick={() => setConfirmDelete({ ids, label: `${ids.length} companies`, clear })}
            >
              Delete
            </Button>
          ) : null
        }
      />

      <Dialog
        open={!!confirmDelete}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        tone="danger"
        icon={<AlertTriangle size={18} />}
        title={`Delete ${confirmDelete?.label}?`}
        description="The company is hidden from ASTRA, including every product's supply picture. Its record is kept in the database, not erased."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        confirmLoading={busy}
        onConfirm={async () => {
          if (!confirmDelete) return;
          const { ids, label, clear } = confirmDelete;
          setBusy(true);
          // Every company is attempted, one at a time, so a failure part-way through doesn't
          // leave the rest undone. Those that failed stay in the dialog, ready to retry.
          const failed: string[] = [];
          for (const id of ids) {
            try {
              const response = await fetch(`/api/companies/${id}`, { method: 'DELETE' });
              if (!response.ok) failed.push(id);
            } catch {
              failed.push(id);
            }
          }
          setBusy(false);
          clear?.();
          router.refresh();

          if (failed.length === 0) {
            toast.success(`Deleted ${label}`);
            setConfirmDelete(null);
          } else {
            toast.error(`${ids.length - failed.length} deleted, ${failed.length} could not be deleted. Try again or cancel.`);
            setConfirmDelete({
              ids: failed,
              label:
                failed.length === ids.length
                  ? label
                  : `${failed.length} ${failed.length === 1 ? 'company' : 'companies'}`,
            });
          }
        }}
      />
    </>
  );
}
