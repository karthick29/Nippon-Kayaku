import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ZodError } from 'zod';
import { PageHeader, Stack } from '@/components/page/PageHeader';
import { Building2, GraduationCap, MapPin, Users } from 'lucide-react';
import { StatCard, TableSkeleton } from '@/components/vbds';
import { EQUIPMENT_MASTER, LOCATIONS } from '@/data/masters';
import { formatNumber } from '@/lib/format';
import type { CompanyQuery, CompanyRow } from '@/lib/types';
import { parseCompanyQuery } from '@/lib/validation';
import { auth } from '@/server/auth';
import { repo } from '@/server/repo';
import { CompaniesTable } from './CompaniesTable';
import { PRODUCT_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: 'Companies' };
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CompaniesPage({ searchParams }: { searchParams: SearchParams }) {
  const [resolved, session] = await Promise.all([searchParams, auth()]);

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved)) {
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else if (value !== undefined) params.set(key, value);
  }

  return (
    <div className="astra-page astra-page--wide">
      <PageHeader
        title="Companies"
        subtitle="Manufacturing partners, their people and their capability."
        crumbs={[{ label: PRODUCT_NAME, href: '/dashboard' }, { label: 'Companies' }]}
      />

      <Suspense fallback={<TableSkeleton rows={10} cols={8} />}>
        <CompaniesLoader params={params} role={session?.user.role ?? 'VIEWER'} />
      </Suspense>
    </div>
  );
}

/** The query string without its sort keys: a hand-typed `sort` the list doesn't offer is dropped, not a 500. */
function withoutSort(params: URLSearchParams): URLSearchParams {
  const copy = new URLSearchParams(params);
  copy.delete('sort');
  copy.delete('dir');
  return copy;
}

/** Parses the list query. An unknown ?sort= falls back to no sort instead of reaching the error boundary. */
function companyQuery(params: URLSearchParams): CompanyQuery {
  try {
    return parseCompanyQuery(params);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    return parseCompanyQuery(withoutSort(params));
  }
}

/** Every page of the filtered list, so the table and the summary stats cover every matching company. */
async function everyCompany(query: CompanyQuery): Promise<CompanyRow[]> {
  const rows: CompanyRow[] = [];
  for (let page = 1; ; page += 1) {
    const result = await repo.listCompanies({ ...query, page, pageSize: 200 });
    rows.push(...result.rows);
    if (result.rows.length === 0 || page >= result.pageCount) return rows;
  }
}

async function CompaniesLoader({
  params,
  role,
}: {
  params: URLSearchParams;
  role: 'ADMIN' | 'MANAGER' | 'ANALYST' | 'VIEWER';
}) {
  const companies = await everyCompany(companyQuery(params));

  const totalStaff = companies.reduce((sum, c) => sum + c.chemicalStaff, 0);
  const totalPhd = companies.reduce((sum, c) => sum + c.phdCount, 0);
  const cities = new Set(companies.map((c) => c.locationId)).size;

  return (
    <Stack gap={16}>
      <div className="astra-grid astra-grid--stats">
        <StatCard label="Companies" value={companies.length} icon={<Building2 size={16} />} tone="primary" />
        <StatCard
          label="Chemical staff"
          value={formatNumber(totalStaff)}
          icon={<Users size={16} />}
          tone="secondary"
          caption="across the panel"
        />
        <StatCard
          label="PhD chemists"
          value={formatNumber(totalPhd)}
          icon={<GraduationCap size={16} />}
          tone="accent"
          caption={`${Math.round((totalPhd / Math.max(1, totalStaff)) * 100)}% of staff`}
        />
        <StatCard label="Locations" value={cities} icon={<MapPin size={16} />} tone="info" caption="cities" />
      </div>

      <CompaniesTable
        companies={companies}
        locations={LOCATIONS}
        equipment={EQUIPMENT_MASTER}
        role={role}
      />
    </Stack>
  );
}
