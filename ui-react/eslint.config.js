import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";
import pluginReact from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import globals from "globals";
import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from "typescript-eslint";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** @type {import('eslint').Linter.Config[]} */
export default defineConfig([
  // Ignore patterns
  {
    ignores: ["node_modules/", "build/", ".eslintrc.js", "**/*.cjs"],
  },
  // JavaScript files
  {
    files: ["**/*.{js,mjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node
      },
    },
  },
  // TypeScript and React files
  {
    files: ["**/*.{ts,tsx,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parser: tseslint.parser,
      globals: {
        ...globals.browser,
        ...globals.node
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
        project: path.join(__dirname, 'tsconfig.json'),
        tsconfigRootDir: __dirname,
      },
    },
    plugins: {
      "@typescript-eslint": tseslint.plugin,
      "import-x": importX,
      react: pluginReact,
      "react-hooks": reactHooks,
    },
    extends: [
      'react-hooks/recommended'
    ],
    settings: {
      react: {
        version: "detect",
      },
      // import-x inspects only these extensions for exports; without .ts/.tsx its rules see nothing.
      "import-x/extensions": [".ts", ".tsx", ".js", ".jsx", ".mjs"],
      "import-x/parsers": { "@typescript-eslint/parser": [".ts", ".tsx"] },
      // Resolves the tsconfig path aliases (@dto, src/…).
      "import-x/resolver-next": [createTypeScriptImportResolver({ project: path.join(__dirname, "tsconfig.json") })],
    },
    rules: {
      // TypeScript rules from both configs
      "@typescript-eslint/array-type": "error",
      "@typescript-eslint/consistent-indexed-object-style": "error",
      "@typescript-eslint/consistent-type-definitions": "error",
      "@typescript-eslint/dot-notation": "warn",
      "@typescript-eslint/only-throw-error": ["error", {
        allow: [{
          from: 'package',
          name: 'Cancel',
          package: 'axios'
        }],
      }],
      "@typescript-eslint/prefer-for-of": "error",
      "@typescript-eslint/prefer-includes": "error",
      "@typescript-eslint/prefer-optional-chain": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/restrict-template-expressions": "error",
      "@typescript-eslint/no-empty-function": "error",
      "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: false }],
      "@typescript-eslint/no-redundant-type-constituents": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-unused-expressions": ["error", { allowShortCircuit: true, allowTernary: true }],
      "@typescript-eslint/unbound-method": ["error", { ignoreStatic: true }],

      // React rules
      "react/jsx-key": "warn",
      "react/prop-types": "off", // Disabled as we use TypeScript
      "react/no-unknown-property": "warn",
      "react/no-unescaped-entities": "warn",
      "react/react-in-jsx-scope": "off", // Not needed with new JSX transform

      // React Hooks rules
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",

      // Import cycles. Disabled until the existing ones are cleaned up: type-only imports count
      // unless written as `import type`. Chunk-level cycles are handled by strictExecutionOrder in config.prod.ts.
      // "import-x/no-cycle": ["warn", { ignoreExternal: true, allowUnsafeDynamicCyclicDependency: true }],

      // General rules
      "prefer-const": "warn",
    },
  }
]);