// ESLint flat config. `npm run lint` runs `eslint .` and never prompts.
// eslint-config-next 15.x still ships eslintrc-style presets, so they are
// loaded through FlatCompat, the way Next's own docs describe.
import { FlatCompat } from '@eslint/eslintrc';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const eslintConfig = [
  {
    // Generated output and dependencies: never lint these.
    ignores: [
      '.next/**',
      'node_modules/**',
      'output/**',
      'out/**',
      'build/**',
      'dist/**',
      'coverage/**',
      'prisma/generated/**',
      'docs/.pdf-src/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
];

export default eslintConfig;
