'use client';

import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@/styles/globals.css';
import { ErrorPanel } from '@/components/shell/ErrorPanel';
import { THEME_INIT_SCRIPT } from '@/components/shell/ThemeProvider';

/**
 * Last-resort boundary, for a failing root layout. It replaces that layout, so it renders its own
 * html and body and loads the same styles and theme script.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" data-theme="light" data-density="compact" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ErrorPanel error={error} reset={reset} />
      </body>
    </html>
  );
}
