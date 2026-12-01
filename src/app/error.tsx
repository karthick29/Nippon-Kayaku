'use client';

import { ErrorPanel } from '@/components/shell/ErrorPanel';

/**
 * Boundary for everything under the root layout. An error boundary never covers its own
 * segment's layout, so this one is the only boundary that catches a failing (app) layout.
 */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorPanel error={error} reset={reset} />;
}
