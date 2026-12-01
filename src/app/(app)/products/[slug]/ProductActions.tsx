'use client';

import { AlertTriangle, Copy, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Role } from '@/lib/types';
import { Button, Dialog, IconButton, Menu, MenuItem, MenuSeparator } from '@/components/vbds';
import { can } from '@/server/rbac';
import { DuplicateProductDialog } from '../DuplicateProductDialog';

export function ProductActions({
  productId,
  productName,
  productSlug,
  role,
}: {
  productId: string;
  productName: string;
  productSlug: string;
  role: Role;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const response = await fetch(`/api/products/${productId}`, { method: 'DELETE' });
      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        throw new Error(body.error?.message ?? 'Could not delete');
      }
      toast.success(`${productName} deleted`);
      router.push('/products');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong');
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  }

  return (
    <>
      {can(role, 'product:update') && (
        <Button variant="outlined" icon={<Pencil size={14} />} href={`/products/${productSlug}/edit`}>
          Edit
        </Button>
      )}

      <Menu trigger={<IconButton icon={<MoreHorizontal size={16} />} label="More actions" variant="outlined" />}>
        {can(role, 'product:create') && (
          <MenuItem icon={<Copy size={14} />} onSelect={() => setDuplicateOpen(true)}>
            Duplicate
          </MenuItem>
        )}
        {can(role, 'product:delete') && (
          <>
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={14} />} danger onSelect={() => setConfirmOpen(true)}>
              Delete product
            </MenuItem>
          </>
        )}
      </Menu>

      <DuplicateProductDialog
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        productId={productId}
        productName={productName}
        onDuplicated={(copy) => {
          router.push(`/products/${copy.slug}`);
          router.refresh();
        }}
      />

      <Dialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        tone="danger"
        icon={<AlertTriangle size={18} />}
        title={`Delete ${productName}?`}
        description="The product is hidden from ASTRA: search, tables, reports and the synthesis graph stop showing it. The record and its supplier links are kept in the database. This build cannot restore a deleted product."
        cancelLabel="Cancel"
        confirmLabel="Delete product"
        confirmLoading={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}
