import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', '.venv', 'data/**']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'react-refresh/only-export-components': [
        'error',
        {
          allowConstantExport: true,
          allowExportNames: ['badgeVariants', 'buttonVariants', 'tabsListVariants'],
        },
      ],
    },
  },
  {
    files: ['ui-v2/src/**/*.{ts,tsx}', 'ui-v3/src/**/*.{ts,tsx}'],
    rules: {
      // These existing context/entry modules share named helpers. Vite can fully
      // reload them when a non-component export changes; they are not refresh boundaries.
      'react-refresh/only-export-components': ['error', {
        allowConstantExport: true,
        allowExportNames: ['badgeVariants', 'buttonVariants', 'tabsListVariants', 'SHEET_TABS', 'sheetTabs', 'usePrefs', 'useStore', 'actionReference', 'useRuleReference', 'referenceLabel', 'spellReference'],
      }],
    },
  },
])
