'use client';

import { Equal, Hexagon, LayoutGrid, List, PenTool, Shapes, SlidersHorizontal, TextSearch, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { Application, EquipmentMaster, Location, ProductCategory, ProductStatus } from '@/lib/types';
import { Badge, Button, Chip, SearchField, SegmentedControl, Select } from '@/components/vbds';
import { useRecentSearches } from '@/components/shell/useRecentSearches';
import { StructureEditorDialog } from '@/components/chem/StructureEditorDialog';
import { SavedDrawings } from '@/components/chem/SavedDrawings';
import type { SavedDrawing } from '@/components/chem/saved-drawings';
import {
  SEARCH_SORTS,
  SIMILARITY_THRESHOLDS,
  changesQueryKind,
  snapThreshold,
  sortOptionValue,
} from '@/components/search/search-options';

/* ════════════════════════════════════════════════════════════════════
   Search controls.

   The URL is the single source of truth for query, filters, sort and
   view — every result state is shareable, bookmarkable and survives back
   navigation. Typing debounces at 200 ms into a `replace`, so the
   history stack keeps one entry per search rather than one per keypress.
   ════════════════════════════════════════════════════════════════════ */

export interface SearchFacets {
  applications: Application[];
  categories: ProductCategory[];
  locations: Location[];
  equipment: EquipmentMaster[];
  statuses: ProductStatus[];
}

type SearchMode = 'text' | 'substructure' | 'similarity' | 'exact';

const MODES: Array<{ value: SearchMode; label: string; icon: ReactNode }> = [
  { value: 'text', label: 'Text', icon: <TextSearch size={13} /> },
  { value: 'substructure', label: 'Substructure', icon: <Hexagon size={13} /> },
  { value: 'similarity', label: 'Similarity', icon: <Shapes size={13} /> },
  { value: 'exact', label: 'Exact structure', icon: <Equal size={13} /> },
];

const PLACEHOLDERS: Record<SearchMode, string> = {
  text: 'Search by product name, CAS number, synonym, formula, company or application…',
  substructure: 'Fragment as SMILES or SMARTS, e.g. C1CO1 for an epoxide…',
  similarity: 'Structure as SMILES — finds similar molecules…',
  exact: 'Structure as SMILES — finds the same compound, and stereoisomers…',
};

/** Example queries per structure mode — each is a real hit in the seed catalogue. */
const STRUCTURE_EXAMPLES: Record<Exclude<SearchMode, 'text'>, Array<{ label: string; query: string }>> = {
  substructure: [
    { label: 'Epoxide', query: 'C1CO1' },
    { label: 'Benzaldehyde', query: 'O=Cc1ccccc1' },
    { label: 'Pyridine', query: 'c1ccncc1' },
    { label: 'Imidazole', query: 'c1cnc[nH]1' },
    { label: 'Acyl chloride (SMARTS)', query: '[CX3](=O)Cl' },
  ],
  similarity: [
    { label: 'Vanillin', query: 'COc1cc(C=O)ccc1O' },
    { label: '2-Methylimidazole', query: 'Cc1ncc[nH]1' },
    { label: 'Chlorpyrifos', query: 'CCOP(=S)(OCC)Oc1nc(Cl)c(Cl)cc1Cl' },
  ],
  exact: [
    { label: 'Epichlorohydrin (racemic)', query: 'ClCC1CO1' },
    { label: 'Morpholine', query: 'C1COCCN1' },
  ],
};

const THRESHOLDS = SIMILARITY_THRESHOLDS.map((v) => ({
  value: String(v),
  label: `≥ ${Math.round(v * 100)}% similar`,
}));

export function SearchControls({
  facets,
  resultCount,
  popular,
  queryPreview,
}: {
  facets: SearchFacets;
  resultCount: number;
  popular: string[];
  /** A picture of the query that was searched, drawn on the server. Structure modes only. */
  queryPreview?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const { recents, addRecent } = useRecentSearches();

  const mode: SearchMode = MODES.some((m) => m.value === params.get('mode')) ? (params.get('mode') as SearchMode) : 'text';
  const isStructure = mode !== 'text';
  const [draft, setDraft] = useState(params.get('q') ?? '');
  const [showFilters, setShowFilters] = useState(false);
  const [drawing, setDrawing] = useState(false);
  /** The saved drawing being edited, when the editor was opened from Saved drawings. */
  const [editingSaved, setEditingSaved] = useState<SavedDrawing | null>(null);
  const committed = useRef(params.get('q') ?? '');

  // Keep the input in sync when the URL changes from elsewhere
  // (a popular-search chip, browser back, a palette navigation).
  useEffect(() => {
    const urlQuery = params.get('q') ?? '';
    if (urlQuery !== committed.current) {
      committed.current = urlQuery;
      setDraft(urlQuery);
    }
  }, [params]);

  // The query string last asked for. A change made before that navigation commits builds on it,
  // not on the params of the render it was clicked in, so two quick changes both survive.
  const requested = useRef<string | null>(null);
  useEffect(() => {
    requested.current = null;
  }, [params]);

  const push = useCallback(
    (mutate: (next: URLSearchParams) => void, replace = false) => {
      const next = new URLSearchParams(requested.current ?? params.toString());
      mutate(next);
      next.delete('page'); // any filter change resets paging
      requested.current = next.toString();
      const url = `${pathname}${next.toString() ? `?${next}` : ''}`;
      startTransition(() => {
        if (replace) router.replace(url, { scroll: false });
        else router.push(url, { scroll: false });
      });
    },
    [params, pathname, router],
  );

  // Debounced commit of the search box.
  useEffect(() => {
    if (draft === committed.current) return;
    // Not while the editor is open: a search running under the drawing would be wasted, and the
    // applied structure should land once the dialog closes. The effect re-runs then.
    if (drawing) return;
    // Structures debounce longer: a half-typed SMILES is usually invalid, and
    // a 422 flashing on every keystroke is noise.
    const timer = setTimeout(() => {
      committed.current = draft;
      push((next) => {
        if (draft.trim()) next.set('q', draft.trim());
        else next.delete('q');
      }, true);
    }, isStructure ? 600 : 200);
    return () => clearTimeout(timer);
  }, [draft, push, isStructure, drawing]);

  /** A text query joins Recent once it is run: on Enter, or when it has stopped changing for 1.5 s. */
  const recordSearch = useCallback(() => {
    const term = draft.trim();
    if (!isStructure && term.length >= 2) addRecent(term);
  }, [draft, isStructure, addRecent]);

  useEffect(() => {
    const timer = setTimeout(recordSearch, 1500);
    return () => clearTimeout(timer);
  }, [recordSearch]);

  /** Text ↔ structure clears the query (a name isn't a SMILES); between structure modes it's kept. */
  function setMode(next: SearchMode) {
    if (next === mode) return;
    const crossing = changesQueryKind(mode, next);
    if (crossing) {
      setDraft('');
      committed.current = '';
    }
    push((p) => {
      if (next === 'text') p.delete('mode');
      else p.set('mode', next);
      if (crossing) p.delete('q');
      if (next !== 'similarity') p.delete('threshold');
      if (next !== 'text') p.delete('sort');
    });
  }

  /** Sort is a URL key only. Each option's direction belongs to the option (see SEARCH_SORTS). */
  function setSort(value: string) {
    push((p) => {
      if (value === 'relevance') p.delete('sort');
      else p.set('sort', value);
    });
  }

  const activeValues = useCallback((key: string) => params.getAll(key).flatMap((v) => v.split(',')).filter(Boolean), [params]);

  const toggle = useCallback(
    (key: string, value: string) => {
      push((p) => {
        const current = p.getAll(key).flatMap((v) => v.split(',')).filter(Boolean);
        const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
        p.delete(key);
        if (next.length) p.set(key, next.join(','));
      });
    },
    [push],
  );

  const activeFilterCount = useMemo(
    () =>
      ['status', 'application', 'category', 'location', 'equipment'].reduce(
        (sum, key) => sum + activeValues(key).length,
        0,
      ),
    [activeValues],
  );

  const view = params.get('view') === 'list' ? 'list' : 'grid';
  const hasQuery = (params.get('q') ?? '').trim().length > 0;

  function clearAll() {
    setDraft('');
    committed.current = '';
    startTransition(() => router.push(isStructure ? `${pathname}?mode=${mode}` : pathname, { scroll: false }));
  }

  return (
    <div className="astra-search-panel">
      <div className="astra-search-panel__modes">
        <SegmentedControl ariaLabel="Search mode" value={mode} onValueChange={(v) => setMode(v as SearchMode)} items={MODES} />
      </div>
      <div className="astra-search-panel__query">
      <SearchField
        hero
        fullWidth
        value={draft}
        onValueChange={setDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') recordSearch();
        }}
        placeholder={PLACEHOLDERS[mode]}
        aria-label={isStructure ? 'Structure query (SMILES or SMARTS)' : 'Search chemicals'}
        spellCheck={!isStructure}
        autoCapitalize="off"
        className={isStructure ? 'astra-search-panel__field--structure' : undefined}
        trailing={pending ? <span className="vbds-spinner vbds-spinner--sm" aria-hidden="true" /> : undefined}
      />
      {isStructure && queryPreview && <div className="astra-search-panel__preview">{queryPreview}</div>}
      {isStructure && (
        <Button variant="outlined" size="lg" icon={<PenTool size={16} />} onClick={() => setDrawing(true)}>
          Draw
        </Button>
      )}
      </div>

      {isStructure && (
        <StructureEditorDialog
          open={drawing}
          onOpenChange={(open) => {
            setDrawing(open);
            if (!open) setEditingSaved(null);
          }}
          initialSmiles={editingSaved ? editingSaved.smiles : draft}
          initialKet={editingSaved?.ket}
          allowQuery={mode === 'substructure'}
          title={mode === 'substructure' ? 'Draw a fragment to search for' : 'Draw a structure to search for'}
          onApply={(structure) => setDraft(structure)}
        />
      )}

      {isStructure && (
        <p className="astra-search-panel__structure-hint">
          {mode === 'substructure'
            ? 'Matches any product containing the fragment. A SMILES fragment doesn’t fix hydrogen counts, so O=Cc1ccccc1 also finds aryl ketones — use SMARTS such as [CH1](=O)c for aldehydes only.'
            : mode === 'similarity'
              ? 'Ranks products by Tanimoto similarity of Morgan fingerprints (radius 2).'
              : 'Identical InChIKey is an exact match; same skeleton with different stereochemistry or isotopes is listed as same connectivity.'}
        </p>
      )}

      {isStructure && (
        <SavedDrawings
          onOpen={(saved) => {
            setEditingSaved(saved);
            setDrawing(true);
          }}
        />
      )}

      {isStructure && !hasQuery && (
        <div className="astra-search-panel__row">
          <span className="astra-search-panel__hint">Try</span>
          {STRUCTURE_EXAMPLES[mode].map((example) => (
            <Chip key={example.query} label={example.label} onClick={() => setDraft(example.query)} />
          ))}
        </div>
      )}

      {!isStructure && !hasQuery && popular.length > 0 && (
        <div className="astra-search-panel__row">
          <span className="astra-search-panel__hint">Popular chemicals</span>
          {popular.map((term) => (
            <Chip key={term} label={term} onClick={() => setDraft(term)} />
          ))}
        </div>
      )}

      {!isStructure && !hasQuery && recents.length > 0 && (
        <div className="astra-search-panel__row">
          <span className="astra-search-panel__hint">Recent</span>
          {recents.slice(0, 5).map((term) => (
            <Chip key={term} label={term} onClick={() => setDraft(term)} />
          ))}
        </div>
      )}

      <div className="astra-search-panel__toolbar">
        <Button
          variant={showFilters ? 'secondary' : 'outlined'}
          size="sm"
          icon={<SlidersHorizontal size={14} />}
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
        >
          Filters
          {activeFilterCount > 0 && (
            <Badge tone="primary" size="sm">
              {activeFilterCount}
            </Badge>
          )}
        </Button>

        {activeFilterCount > 0 && (
          <Button variant="text" size="sm" icon={<X size={13} />} onClick={clearAll}>
            Clear all
          </Button>
        )}

        <span className="astra-search-panel__count" role="status" aria-live="polite">
          {pending ? 'Searching…' : `${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
        </span>

        <div style={{ flex: 1 }} />

        {mode === 'similarity' && (
          <Select
            options={THRESHOLDS}
            value={String(snapThreshold(params.get('threshold')))}
            onChange={(e) => push((p) => p.set('threshold', e.target.value))}
            aria-label="Minimum similarity"
            className="astra-search-panel__sort"
          />
        )}

        {!isStructure && (
          <Select
            options={SEARCH_SORTS}
            value={sortOptionValue(params)}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort results"
            className="astra-search-panel__sort"
          />
        )}

        <SegmentedControl
          ariaLabel="Result layout"
          value={view}
          onValueChange={(v) => push((p) => p.set('view', v))}
          items={[
            { value: 'grid', label: 'Grid', icon: <LayoutGrid size={13} /> },
            { value: 'list', label: 'List', icon: <List size={13} /> },
          ]}
        />
      </div>

      {showFilters && (
        <div className="astra-facets">
          <FacetGroup
            label="Status"
            options={facets.statuses.map((s) => ({ value: s, label: s }))}
            active={activeValues('status')}
            onToggle={(v) => toggle('status', v)}
          />
          <FacetGroup
            label="Application"
            options={facets.applications.map((a) => ({ value: a.id, label: a.name }))}
            active={activeValues('application')}
            onToggle={(v) => toggle('application', v)}
          />
          <FacetGroup
            label="Category"
            options={facets.categories.map((c) => ({ value: c.id, label: c.name }))}
            active={activeValues('category')}
            onToggle={(v) => toggle('category', v)}
          />
          <FacetGroup
            label="Location"
            options={facets.locations.map((l) => ({ value: l.id, label: l.name }))}
            active={activeValues('location')}
            onToggle={(v) => toggle('location', v)}
          />
          <FacetGroup
            label="Supplier capability"
            options={facets.equipment.map((e) => ({ value: e.key, label: e.name }))}
            active={activeValues('equipment')}
            onToggle={(v) => toggle('equipment', v)}
          />
        </div>
      )}
    </div>
  );
}

function FacetGroup({
  label,
  options,
  active,
  onToggle,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  active: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <fieldset className="astra-facets__group">
      <legend className="astra-facets__legend">{label}</legend>
      <div className="astra-facets__chips">
        {options.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={active.includes(option.value)}
            onClick={() => onToggle(option.value)}
          />
        ))}
      </div>
    </fieldset>
  );
}
