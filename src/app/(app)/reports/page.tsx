import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/page/PageHeader';
import { EQUIPMENT_MASTER } from '@/data/masters';
import { auth } from '@/server/auth';
import { can } from '@/server/rbac';
import { repo } from '@/server/repo';
import { everyRow } from './every-row';
import { exportAccess } from './export-access';
import { ReportBuilder } from './ReportBuilder';
import { PRODUCT_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await auth();
  const role = session?.user.role;
  if (!can(role, 'report:read')) redirect('/dashboard');

  const [products, companies] = await Promise.all([
    everyRow((page) => repo.listProducts({ page, pageSize: 200, sort: 'name' })),
    everyRow((page) => repo.listCompanies({ page, pageSize: 200, sort: 'name' })),
  ]);

  return (
    <div className="astra-page astra-page--wide">
      <PageHeader
        title="Reports"
        subtitle="Pick a report, check the preview, export as CSV, Excel or PDF."
        crumbs={[{ label: PRODUCT_NAME, href: '/dashboard' }, { label: 'Reports' }]}
      />

      <ReportBuilder
        products={products}
        companies={companies}
        equipment={EQUIPMENT_MASTER}
        exportAccess={exportAccess(role)}
      />
    </div>
  );
}
