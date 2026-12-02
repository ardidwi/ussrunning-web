import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

// ESLint flat config for Next 16, as documented in
// node_modules/next/dist/docs/01-app/03-api-reference/05-config/03-eslint.md.
// `next lint` was removed in Next 16, so `npm run lint` calls the ESLint CLI directly.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    rules: {
      // The codebase uses a leading underscore for intentionally discarded values, mostly
      // rest-destructuring that strips fields before returning a DTO (`const { body: _body, ...summary } = story`).
      // Everything else stays a warning, as configured by eslint-config-next/typescript.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // Node-only CommonJS verification scripts (Playwright/Chromium runners and contract checks).
    // `require` is the module system of a .cjs file, not a style choice.
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Node test harnesses and scripts are never bundled by Next. They load TypeScript sources through a
    // local CommonJS shim (`const module = { exports: {} }`) and use a helper named `use(account)` to switch
    // the fake session; neither is a Next module-variable assignment nor a React Hook.
    files: ["tests/**", "scripts/**", "e2e/**", "docs/**"],
    rules: {
      "@next/next/no-assign-module-variable": "off",
      "react-hooks/rules-of-hooks": "off",
    },
  },
  {
    // app/admin/page.tsx is a shared file owned by the Admin UI lane; its local `module` (the selected CMS
    // module id) is a server component variable, not the CommonJS `module`. Scoped to this one file and rule
    // until the owning lane renames it to `moduleId` (requested in the tooling handover).
    files: ["app/admin/page.tsx"],
    rules: { "@next/next/no-assign-module-variable": "off" },
  },
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Tool output:
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
