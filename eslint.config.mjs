// Configuración central de ESLint para el monorepo TapKeyPass — Ing. Heri Espinosa
// Aplica reglas estrictas de TypeScript, prohibición de `any` y seguridad de hooks en React / React Native.
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-firefox/**',
      '**/.expo/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/.next/**',
      'apps/web/next-env.d.ts',
      'apps/console/next-env.d.ts',
      'apps/relay-server/src/generated/**',
      'playwright-report/**',
      'test-results/**',
      'apps/mobile/babel.config.cjs',
      'apps/mobile/metro.config.cjs',
      'docs/presentacion/**/*.js',
      'tools/sandbox/public/**/*.js',
      'tools/sandbox/server.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    rules: {
      'no-console': 'off',
    },
  },
);
