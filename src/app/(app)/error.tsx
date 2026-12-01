'use client';

import { ErrorPanel } from '@/components/shell/ErrorPanel';

/** Boundary for the pages inside the (app) shell. The shell's own layout is caught by src/app/error.tsx. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorPanel error={error} reset={reset} />;
}
