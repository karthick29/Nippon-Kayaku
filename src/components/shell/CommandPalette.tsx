'use client';

import { Command } from 'cmdk';
import * as RDialog from '@radix-ui/react-dialog';
import {
  Beaker,
  Building2,
  ChartNoAxesColumn,
  FileText,
  FlaskConical,
  Home,
  MapPin,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Tags,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PRODUCT_NAME } from '@/lib/brand';
import type { SearchHit } from '@/lib/types';
import { useTheme } from './ThemeProvider';
import { useRecentSearches } from './useRecentSearches';

/* ════════════════════════════════════════════════════════════════════
   ⌘K command palette.

   Single entry point for navigation, actions and unified search across
   products, companies, applications and locations. Debounced at 140 ms —
   fast enough to feel instant, slow enough not to fire on every
   keystroke of a long CAS number.
   ════════════════════════════════════════════════════════════════════ */

interface StaticCommand {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords: string;
  run: (ctx: { router: ReturnType<typeof useRouter>; toggleTheme: () => void }) => void;
}

const NAVIGATION: StaticCommand[] = [
  { id: 'nav-dashboard', label: 'Dashboard', icon: <Home size={14} />, keywords: 'home overview kpi', run: ({ router }) => router.push('/dashboard') },
  { id: 'nav-search', label: 'Search Chemicals', icon: <Search size={14} />, keywords: 'find cas molecule', run: ({ router }) => router.push('/search') },
  { id: 'nav-products', label: 'Products', icon: <FlaskConical size={14} />, keywords: 'chemicals catalogue table', run: ({ router }) => router.push('/products') },
  { id: 'nav-companies', label: 'Companies', icon: <Building2 size={14} />, keywords: 'suppliers cdmo manufacturers', run: ({ router }) => router.push('/companies') },
  { id: 'nav-analytics', label: 'Analytics', icon: <ChartNoAxesColumn size={14} />, keywords: 'charts insights metrics', run: ({ router }) => router.push('/analytics') },
  { id: 'nav-reports', label: 'Reports', icon: <FileText size={14} />, keywords: 'export pdf excel', run: ({ router }) => router.push('/reports') },
  { id: 'nav-settings', label: 'Settings', icon: <Settings size={14} />, keywords: 'users roles master data audit', run: ({ router }) => router.push('/settings') },
];

const ACTIONS: StaticCommand[] = [
  {
    id: 'act-new-product',
    label: 'Add product',
    hint: 'Open the new product wizard',
    icon: <Plus size={14} />,
    keywords: 'create new chemical',
    run: ({ router }) => router.push('/products/new'),
  },
  {
    id: 'act-theme',
    label: 'Toggle theme',
    hint: 'Switch between light and dark',
    icon: <Sun size={14} />,
    keywords: 'dark light appearance',
    run: ({ toggleTheme }) => toggleTheme(),
  },
];

const HIT_ICON: Record<SearchHit['type'], ReactNode> = {
  product: <Beaker size={14} />,
  company: <Building2 size={14} />,
  application: <Tags size={14} />,
  location: <MapPin size={14} />,
};

/** One search response, tagged with the trimmed query it answers. */
type SearchResult =
  | { query: string; status: 'ok'; hits: SearchHit[] }
  | { query: string; status: 'unauthorized' }
  | { query: string; status: 'failed' };

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const { recents, addRecent } = useRecentSearches();

  const trimmed = query.trim();
  const searching = trimmed.length >= 2;
  // A response counts only for the query it answers, so hits for an earlier query are never shown
  // or selectable. While the answer to the current query is pending, the list stays empty.
  const current = searching && result?.query === trimmed ? result : null;
  const loading = searching && current === null;
  const hits = current?.status === 'ok' ? current.hits : [];

  // Debounced unified search. Each request is aborted when the query changes, so a slow earlier
  // response cannot overwrite a later one, and an aborted request never sets state.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}&limit=12`, { signal: controller.signal })
        .then(async (response): Promise<SearchResult> => {
          if (response.status === 401) return { query: term, status: 'unauthorized' };
          if (!response.ok) return { query: term, status: 'failed' };
          const body = (await response.json()) as { data?: SearchHit[] };
          return { query: term, status: 'ok', hits: body.data ?? [] };
        })
        .catch((): SearchResult | null => (controller.signal.aborted ? null : { query: term, status: 'failed' }))
        .then((next) => {
          if (next && !controller.signal.aborted) setResult(next);
        });
    }, 140);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Reset on close so the next ⌘K opens clean.
  useEffect(() => {
    if (!open) {
      setQuery('');
      setResult(null);
    }
  }, [open]);

  const go = useCallback(
    (href: string, label?: string) => {
      if (label) addRecent(label);
      onOpenChange(false);
      router.push(href);
    },
    [addRecent, onOpenChange, router],
  );

  const staticCommands = useMemo(() => ({ NAVIGATION, ACTIONS }), []);

  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="vbds-dialog-scrim" />
        <RDialog.Content className="astra-cmdk" aria-label="Command palette">
          <RDialog.Title className="astra-sr-only">Search and commands</RDialog.Title>
          <RDialog.Description className="astra-sr-only">
            Search products, companies, applications and locations, or run a command.
          </RDialog.Description>

          <Command shouldFilter={false} loop>
            <div className="astra-cmdk__input-row">
              <Search size={17} style={{ color: 'var(--vbds-text-tertiary)', flexShrink: 0 }} aria-hidden="true" />
              <Command.Input
                className="astra-cmdk__input"
                value={query}
                onValueChange={setQuery}
                placeholder="Search chemicals, CAS numbers, companies…"
                autoFocus
              />
              {loading && <span className="vbds-spinner vbds-spinner--sm" aria-label="Searching" />}
            </div>

            <Command.List className="astra-cmdk__list">
              {/* cmdk forces role="presentation" on Empty, so the alert role sits on an inner element. */}
              {current?.status === 'unauthorized' && (
                <Command.Empty className="astra-cmdk__empty">
                  <span role="alert">
                    Your session has ended. <Link href="/sign-in">Sign in again</Link> to search.
                  </span>
                </Command.Empty>
              )}
              {current?.status === 'failed' && (
                <Command.Empty className="astra-cmdk__empty">
                  <span role="alert">Search is unavailable right now. Try again in a moment.</span>
                </Command.Empty>
              )}
              {current?.status === 'ok' && hits.length === 0 && (
                <Command.Empty className="astra-cmdk__empty">
                  No matches for “{trimmed}”. Try a CAS number, a product name, or a company.
                </Command.Empty>
              )}

              {hits.length > 0 && (
                <Command.Group heading="Results" className="astra-cmdk__group">
                  {hits.map((hit) => (
                    <Command.Item
                      key={`${hit.type}-${hit.id}`}
                      value={`${hit.type}-${hit.id}`}
                      className="astra-cmdk__item"
                      onSelect={() => go(hit.href, hit.title)}
                    >
                      <span className="astra-cmdk__item-icon" aria-hidden="true">
                        {HIT_ICON[hit.type]}
                      </span>
                      <span className="astra-cmdk__item-main">
                        <span className="astra-cmdk__item-title">{hit.title}</span>
                        <span className="astra-cmdk__item-sub">
                          {hit.subtitle} · matched {hit.matchedField.toLowerCase()}
                        </span>
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {!searching && recents.length > 0 && (
                <Command.Group heading="Recent searches">
                  {recents.slice(0, 4).map((term) => (
                    <Command.Item
                      key={`recent-${term}`}
                      value={`recent-${term}`}
                      className="astra-cmdk__item"
                      onSelect={() => setQuery(term)}
                    >
                      <span className="astra-cmdk__item-icon" aria-hidden="true">
                        <Search size={14} />
                      </span>
                      <span className="astra-cmdk__item-main">
                        <span className="astra-cmdk__item-title">{term}</span>
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {!searching && (
                <>
                  <Command.Group heading="Go to">
                    {staticCommands.NAVIGATION.map((c) => (
                      <Command.Item
                        key={c.id}
                        value={c.id}
                        className="astra-cmdk__item"
                        onSelect={() => {
                          onOpenChange(false);
                          c.run({ router, toggleTheme });
                        }}
                      >
                        <span className="astra-cmdk__item-icon" aria-hidden="true">
                          {c.icon}
                        </span>
                        <span className="astra-cmdk__item-main">
                          <span className="astra-cmdk__item-title">{c.label}</span>
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>

                  <Command.Group heading="Actions">
                    {staticCommands.ACTIONS.map((c) => (
                      <Command.Item
                        key={c.id}
                        value={c.id}
                        className="astra-cmdk__item"
                        onSelect={() => {
                          if (c.id !== 'act-theme') onOpenChange(false);
                          c.run({ router, toggleTheme });
                        }}
                      >
                        <span className="astra-cmdk__item-icon" aria-hidden="true">
                          {c.id === 'act-theme' ? (
                            theme === 'dark' ? (
                              <Sun size={14} />
                            ) : (
                              <Moon size={14} />
                            )
                          ) : (
                            c.icon
                          )}
                        </span>
                        <span className="astra-cmdk__item-main">
                          <span className="astra-cmdk__item-title">{c.label}</span>
                          {c.hint && <span className="astra-cmdk__item-sub">{c.hint}</span>}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                </>
              )}
            </Command.List>

            <div className="astra-cmdk__footer">
              <span className="astra-kbd">↑↓</span> navigate
              <span className="astra-kbd">↵</span> open
              <span className="astra-kbd">esc</span> close
              <span style={{ marginLeft: 'auto' }}>
                {current?.status === 'ok' ? `${hits.length} ${hits.length === 1 ? 'result' : 'results'}` : PRODUCT_NAME}
              </span>
            </div>
          </Command>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
