import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { repo } from '@/server/repo';
import { safeNextPath } from '@/server/next-path';
import { SignInForm } from './SignInForm';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

/** How many accounts the demo affordance offers. */
const DEMO_ACCOUNT_COUNT = 4;
/** The password every demo account accepts. Development only; never sent to a production page. */
const DEMO_PASSWORD = 'astra-demo';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  const next = safeNextPath(from);

  const session = await auth();
  if (session) redirect(next ?? '/dashboard');

  // Demo affordance: in development, the first few active accounts are offered as one-click logins so
  // the app is explorable without credentials. Production never sends the directory to an anonymous
  // visitor. Remove this, and the `accounts` prop, when wiring a real identity provider.
  const demo = process.env.NODE_ENV !== 'production';
  const accounts = demo
    ? (await repo.listUsers())
        .filter((u) => u.active)
        .slice(0, DEMO_ACCOUNT_COUNT)
        .map((u) => ({ name: u.name, email: u.email, role: u.role, title: u.title }))
    : [];

  return <SignInForm accounts={accounts} demoPassword={demo ? DEMO_PASSWORD : null} next={next ?? ''} />;
}
