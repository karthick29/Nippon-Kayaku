'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ProductRow } from '@/lib/types';
import { Dialog, TextField } from '@/components/vbds';
import { casSchema } from '@/lib/validation';

/* ════════════════════════════════════════════════════════════════════
   Duplicate a product. The copy needs its own CAS number, which the user
   types here: a CAS number belongs to one active product (decision D9),
   so a copy cannot keep the source's. The same checksum as the create
   form runs here, and the API checks the number again, showing any
   problem on this field.
   ════════════════════════════════════════════════════════════════════ */

export function DuplicateProductDialog({
  open,
  onOpenChange,
  productId,
  productName,
  onDuplicated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  productName: string;
  onDuplicated: (copy: ProductRow) => void;
}) {
  const [casNumber, setCasNumber] = useState('');
  const [casError, setCasError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  function reset() {
    setCasNumber('');
    setCasError(undefined);
  }

  async function submit() {
    const checked = casSchema.safeParse(casNumber);
    if (!checked.success) {
      setCasError(checked.error.issues[0]?.message ?? 'Enter a CAS number');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/products/${productId}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ casNumber: checked.data }),
      });
      const body = (await response.json()) as {
        data?: ProductRow;
        error?: { message: string; fields?: Record<string, string> };
      };

      if (!response.ok || !body.data) {
        if (body.error?.fields?.casNumber) {
          setCasError(body.error.fields.casNumber);
          return;
        }
        throw new Error(body.error?.message ?? 'Could not duplicate the product');
      }

      toast.success(`Duplicated ${productName}`);
      reset();
      onOpenChange(false);
      onDuplicated(body.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      icon={<Copy size={18} />}
      title={`Duplicate ${productName}`}
      description="The copy gets its own CAS number. A CAS number belongs to one active product, so the copy cannot keep this one's."
      cancelLabel="Cancel"
      confirmLabel="Duplicate"
      confirmLoading={busy}
      onConfirm={() => void submit()}
    >
      <TextField
        label="CAS number of the copy"
        required
        fullWidth
        placeholder="000000-00-0"
        value={casNumber}
        onChange={(e) => {
          setCasNumber(e.target.value);
          setCasError(undefined);
        }}
        error={!!casError}
        supportingText={casError ?? 'Format 000000-00-0'}
      />
    </Dialog>
  );
}
