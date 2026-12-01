import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/page/PageHeader';
import { APPLICATIONS, CATEGORIES } from '@/data/masters';
import type { CompanyRow } from '@/lib/types';
import { auth } from '@/server/auth';
import { can } from '@/server/rbac';
import { repo } from '@/server/repo';
import { ProductWizard } from './ProductWizard';
import { PRODUCT_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: 'Add Product' };
export const dynamic = 'force-dynamic';

export default async function NewProductPage() {
  const session = await auth();
  // Server-side authorisation. Hiding the button is a courtesy; this is
  // the control.
  if (!can(session?.user.role, 'product:create')) redirect('/products');

  const companies = await allCompanies();

  return (
    <div className="astra-page">
      <PageHeader
        title="Add Product"
        subtitle="Three steps: identify the chemical, map its suppliers, review and submit."
        crumbs={[
          { label: PRODUCT_NAME, href: '/dashboard' },
          { label: 'Products', href: '/products' },
          { label: 'Add Product' },
        ]}
      />

      <ProductWizard applications={APPLICATIONS} categories={CATEGORIES} companies={companies} />
    </div>
  );
}

/** Every company, for the mapping step. A repository list returns at most 200 rows per call, so walk the pages. */
async function allCompanies(): Promise<CompanyRow[]> {
  const rows: CompanyRow[] = [];
  for (let page = 1; ; page += 1) {
    const result = await repo.listCompanies({ page, pageSize: 200, sort: 'name' });
    rows.push(...result.rows);
    if (page >= result.pageCount) return rows;
  }
}
