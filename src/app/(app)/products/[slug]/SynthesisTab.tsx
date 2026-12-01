import Link from 'next/link';
import { GitBranch, Route as RouteIcon, TriangleAlert } from 'lucide-react';
import { StructureImage } from '@/components/chem/StructureImage';
import { Stack } from '@/components/page/PageHeader';
import { Badge, Card, CardHeader, EmptyState } from '@/components/vbds';
import { formatDate, orDash } from '@/lib/format';
import { statusTone } from '@/lib/status';
import { MAP_DEPTH, ROUTE_ROLE_LABELS, supplyRisk, type SynthesisMap } from '@/lib/synthesis';
import type { ProductSummary, RouteInputView, SynthesisRouteView, WhereUsedEntry } from '@/lib/types';
import { AddRouteButton, RouteActions, type CatalogueOption } from './RouteEditor';
import { SynthesisMapDiagram } from './SynthesisMap';

/* ════════════════════════════════════════════════════════════════════
   Synthesis tab — "Made from" (this product's routes) and "Used in"
   (everything made from it, directly or through intermediates).

   The supply signal comes from data ASTRA already has: a catalogue
   input's mapped supplier count. One supplier means one failure stops
   the route — the question this tab exists to answer.
   ════════════════════════════════════════════════════════════════════ */

export function SynthesisTab({
  product,
  routes,
  whereUsed,
  canEdit,
  catalogue,
  map,
}: {
  product: { id: string; name: string; smiles?: string };
  routes: SynthesisRouteView[];
  whereUsed: WhereUsedEntry[];
  canEdit: boolean;
  catalogue: CatalogueOption[];
  /** The product alone (no routes, no uses) has nothing to draw. */
  map: SynthesisMap;
}) {
  const preferred = routes.find((r) => r.isPreferred) ?? routes[0];
  // Same predicate as the table's supply badge, so the callout and the table agree.
  // A removed input is included: it is named as removed, and it has no page to link to.
  const atRisk = (preferred?.inputs ?? []).filter(
    (input) => input.product && supplyRisk(input.product.companyCount) !== 'covered',
  );
  const noSource = atRisk.some((input) => input.product!.companyCount === 0);

  return (
    <Stack gap={16}>
      {atRisk.length > 0 && (
        <div className="astra-callout astra-callout--warning" role="status">
          <TriangleAlert size={16} aria-hidden="true" />
          <p>
            <strong>Supply risk on the preferred route.</strong>{' '}
            {atRisk.map((input, i) => (
              <span key={input.id}>
                {i > 0 && (i === atRisk.length - 1 ? ' and ' : ', ')}
                {input.product!.deleted ? (
                  input.product!.name
                ) : (
                  <Link href={`/products/${input.product!.slug}?tab=companies`}>{input.product!.name}</Link>
                )}{' '}
                ({riskWords(input.product!)})
              </span>
            ))}{' '}
            — {noSource ? 'production of' : 'one supplier failing would stop production of'} {product.name}
            {noSource ? ' has no secured source today.' : '.'}
          </p>
        </div>
      )}

      {map.nodes.length > 1 && (
        <Card padding="md">
          <CardHeader
            title="Synthesis map"
            subtitle={`Inputs on the left follow the preferred route. Products made from ${product.name} on the right use any recorded route. Up to ${MAP_DEPTH} steps each way.`}
          />
          <SynthesisMapDiagram map={map} productName={product.name} />
        </Card>
      )}

      <Card padding="md">
        <CardHeader
          title="Made from"
          subtitle={`How ${product.name} is synthesised${routes.length > 1 ? ` — ${routes.length} routes, preferred first` : ''}`}
          action={
            canEdit ? (
              <AddRouteButton
                productId={product.id}
                productName={product.name}
                catalogue={catalogue}
                isFirstRoute={routes.length === 0}
              />
            ) : undefined
          }
        />
        {routes.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<RouteIcon size={20} />}
            title="No synthesis route recorded"
            description={
              canEdit
                ? 'Add a route to record the building blocks, reagents and catalysts this product is made from.'
                : 'No one has recorded how this product is made yet.'
            }
          />
        ) : (
          <Stack gap={16}>
            {routes.map((route) => (
              <RouteCard key={route.id} route={route} product={product} canEdit={canEdit} catalogue={catalogue} />
            ))}
          </Stack>
        )}
      </Card>

      <Card padding="md">
        <CardHeader
          title="Used in"
          subtitle={`Products made from ${product.name}, directly or through intermediates`}
        />
        {whereUsed.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<GitBranch size={20} />}
            title="Not used to make any recorded product"
            description={`When a synthesis route lists ${product.name} as an input, that product appears here — including anything made from it in later steps.`}
          />
        ) : (
          <WhereUsedTable entries={whereUsed} />
        )}
      </Card>
    </Stack>
  );
}

/* ── Made from ──────────────────────────────────────────────────── */

function RouteCard({
  route,
  product,
  canEdit,
  catalogue,
}: {
  route: SynthesisRouteView;
  product: { id: string; name: string; smiles?: string };
  canEdit: boolean;
  catalogue: CatalogueOption[];
}) {
  const titleId = `route-${route.id}`;
  return (
    <section className="astra-route-card" aria-labelledby={titleId}>
      <header className="astra-route-card__header">
        <div style={{ minWidth: 0 }}>
          <h4 id={titleId} className="astra-route-card__title">
            {route.name}
          </h4>
          <div className="astra-route-card__meta">
            {route.isPreferred && (
              <Badge tone="primary" size="sm">
                Preferred
              </Badge>
            )}
            {route.reviewStatus === 'reviewed' ? (
              <Badge tone="success" size="sm" dot>
                Reviewed
              </Badge>
            ) : (
              <Badge tone="warning" size="sm" dot>
                Awaiting chemist review
              </Badge>
            )}
            <span>
              {route.inputs.length} {route.inputs.length === 1 ? 'input' : 'inputs'} · updated {formatDate(route.updatedAt)}
            </span>
          </div>
        </div>
        {canEdit && <RouteActions route={route} productId={product.id} productName={product.name} catalogue={catalogue} />}
      </header>

      {route.notes && <p className="astra-route-card__notes">{route.notes}</p>}

      <ReactionScheme route={route} product={product} />

      <div className="astra-scroll-x">
        <table className="astra-table astra-table--wrap">
          <caption className="astra-sr-only">Inputs to {route.name}</caption>
          <thead>
            <tr>
              <th className="astra-table__lead">Input</th>
              <th style={{ width: 136 }}>Structure</th>
              <th>CAS number</th>
              <th>Role</th>
              <th>Supply</th>
              <th>Quantity</th>
            </tr>
          </thead>
          <tbody>
            {route.inputs.map((input) => (
              <InputRow key={input.id} input={input} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ── Reaction scheme ────────────────────────────────────────────── */

/**
 * The route drawn the way a chemist writes it: building blocks joined by "+",
 * an arrow carrying reagents, catalysts and solvents, then the product.
 *
 * Derived from the route's inputs — nothing extra is stored, so the scheme can
 * never disagree with the table under it. Each structure is its own themed
 * depiction (not one RDKit reaction image), which keeps catalogue inputs
 * clickable and lets the scheme wrap on a narrow screen.
 */
function ReactionScheme({ route, product }: { route: SynthesisRouteView; product: { name: string; smiles?: string } }) {
  const nameOf = (input: RouteInputView) => input.product?.name ?? input.externalName ?? 'Unnamed input';
  const reactants = route.inputs.filter((input) => input.role === 'building-block');
  const conditions = route.inputs.filter((input) => input.role !== 'building-block');
  // With no building block recorded there is nothing on the left of the arrow to draw.
  if (reactants.length === 0) return null;

  const summary = `${reactants.map(nameOf).join(' plus ')}${
    conditions.length ? `, with ${conditions.map(nameOf).join(', ')},` : ''
  } gives ${product.name}`;

  return (
    <div className="astra-scheme" role="group" aria-label={`Reaction scheme: ${summary}`}>
      {reactants.map((input, index) => (
        <span className="astra-scheme__group" key={input.id}>
          {index > 0 && (
            <span className="astra-scheme__plus" aria-hidden="true">
              +
            </span>
          )}
          <SchemeSpecies
            name={nameOf(input)}
            smiles={input.product?.smiles ?? input.externalSmiles}
            href={input.product && !input.product.deleted ? `/products/${input.product.slug}` : undefined}
            note={input.quantity}
          />
        </span>
      ))}

      <span className="astra-scheme__arrow">
        <span className="astra-scheme__conditions">
          {conditions.map((input) => (
            <span key={input.id} className="astra-scheme__condition">
              {nameOf(input)}
              {input.role !== 'reagent' && <span className="astra-muted"> ({ROUTE_ROLE_LABELS[input.role].toLowerCase()})</span>}
            </span>
          ))}
        </span>
        <svg className="astra-scheme__shaft" viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="6" x2="112" y2="6" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg className="astra-scheme__head" viewBox="0 0 10 12" aria-hidden="true">
          <path d="M0 1 L9 6 L0 11 Z" />
        </svg>
      </span>

      <SchemeSpecies name={product.name} smiles={product.smiles} isProduct />
    </div>
  );
}

function SchemeSpecies({
  name,
  smiles,
  href,
  note,
  isProduct = false,
}: {
  name: string;
  smiles?: string;
  href?: string;
  note?: string;
  isProduct?: boolean;
}) {
  return (
    <span className={`astra-scheme__species${isProduct ? ' astra-scheme__species--product' : ''}`}>
      <StructureImage smiles={smiles} name={name} size="sm" />
      <span className="astra-scheme__name">
        {href ? (
          <Link className="astra-table__link" href={href}>
            {name}
          </Link>
        ) : (
          name
        )}
      </span>
      {note && <span className="astra-scheme__note">{note}</span>}
    </span>
  );
}

function InputRow({ input }: { input: RouteInputView }) {
  const name = input.product?.name ?? input.externalName ?? 'Unnamed input';
  return (
    <tr>
      <td className="astra-table__lead">
        <span className="astra-route-input__name">
          {input.product && !input.product.deleted ? (
            <Link className="astra-table__link" href={`/products/${input.product.slug}`}>
              {input.product.name}
            </Link>
          ) : (
            name
          )}
          {input.product ? (
            input.product.deleted ? (
              <Badge tone="danger" size="sm">
                Removed from catalogue
              </Badge>
            ) : (
              <Badge tone="info" size="sm">
                Catalogue
              </Badge>
            )
          ) : (
            <Badge size="sm">External</Badge>
          )}
        </span>
      </td>
      <td>
        <StructureImage smiles={input.product?.smiles ?? input.externalSmiles} name={name} size="xs" />
      </td>
      <td className="astra-table__mono">{orDash(input.product?.casNumber ?? input.externalCas)}</td>
      <td>
        <Badge size="sm">{ROUTE_ROLE_LABELS[input.role]}</Badge>
      </td>
      <td>{input.product ? <SupplyBadge product={input.product} /> : <span className="astra-muted">Not tracked</span>}</td>
      <td>{orDash(input.quantity)}</td>
    </tr>
  );
}

/** Plain words for the supply callout, e.g. "removed from catalogue, single supplier". */
function riskWords(product: ProductSummary): string {
  const supply = product.companyCount === 0 ? 'no mapped supplier' : 'single supplier';
  return product.deleted ? `removed from catalogue, ${supply}` : supply;
}

function SupplyBadge({ product }: { product: ProductSummary }) {
  const risk = supplyRisk(product.companyCount);
  const label =
    risk === 'none' ? 'No supplier' : risk === 'single' ? 'Single source' : `${product.companyCount} suppliers`;
  const badge = (
    <Badge tone={risk === 'none' ? 'danger' : risk === 'single' ? 'warning' : 'success'} size="sm" dot>
      {label}
    </Badge>
  );
  // A removed product has no page to link to: its supply badge stands alone.
  if (product.deleted) return badge;
  return (
    <Link className="astra-plain-link" href={`/products/${product.slug}?tab=companies`} title="See who can supply it">
      {badge}
    </Link>
  );
}

/* ── Used in ────────────────────────────────────────────────────── */

function WhereUsedTable({ entries }: { entries: WhereUsedEntry[] }) {
  return (
    <div className="astra-scroll-x">
      <table className="astra-table astra-table--wrap">
        <caption className="astra-sr-only">Products made from this product</caption>
        <thead>
          <tr>
            <th className="astra-table__lead">Product</th>
            <th style={{ width: 136 }}>Structure</th>
            <th>Link</th>
            <th>Route</th>
            <th>Used as</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.product.id}>
              <td className="astra-table__lead">
                <Link className="astra-table__link" href={`/products/${entry.product.slug}?tab=synthesis`}>{entry.product.name}</Link>
                <div className="astra-table__mono astra-muted">{entry.product.casNumber}</div>
              </td>
              <td>
                <StructureImage smiles={entry.product.smiles} name={entry.product.name} size="xs" />
              </td>
              <td>
                {entry.depth === 1 ? (
                  'Direct input'
                ) : (
                  <span>
                    {entry.depth} steps, via{' '}
                    {entry.via.map((step, i) => (
                      <span key={step.id}>
                        {i > 0 && ' → '}
                        <Link className="astra-table__link" href={`/products/${step.slug}?tab=synthesis`}>{step.name}</Link>
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td>{entry.routeName}</td>
              <td>
                <Badge size="sm">{ROUTE_ROLE_LABELS[entry.role]}</Badge>
              </td>
              <td>
                <Badge tone={statusTone(entry.product.status)} size="sm" dot>
                  {entry.product.status}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
