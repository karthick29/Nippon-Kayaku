'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { IconButton, SearchField } from '@/components/vbds';

/** The rail's search: the fastest route into the catalogue for someone who has a name in mind. */
export function DashboardSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  }

  return (
    <form role="search" onSubmit={submit} className="astra-dash-rail__search">
      <div style={{ flex: 1, minWidth: 0 }}>
        <SearchField
          fullWidth
          value={query}
          onValueChange={setQuery}
          placeholder="Product, CAS, supplier…"
          aria-label="Search chemicals"
        />
      </div>
      <IconButton type="submit" variant="tonal" icon={<Search size={14} />} label="Search" />
    </form>
  );
}
