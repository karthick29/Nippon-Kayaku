import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/page/PageHeader';
import { SettingsNav } from './SettingsNav';
import { PRODUCT_NAME } from '@/lib/brand';
import { auth } from '@/server/auth';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const session = await auth();

  return (
    <div className="astra-page">
      <PageHeader
        title="Settings"
        subtitle="Preferences, people, permissions, master data and the audit trail."
        crumbs={[{ label: PRODUCT_NAME, href: '/dashboard' }, { label: 'Settings' }]}
      />

      <div className="astra-settings">
        <SettingsNav role={session?.user.role} />
        <div style={{ minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}
