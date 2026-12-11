// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import nextPlugin from "@next/eslint-plugin-next";
import convexPlugin from "@convex-dev/eslint-plugin";
import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/coverage/**",
      "**/convex/_generated/**",
      "**/next-env.d.ts",
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  comments.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: {
          allowDefaultProject: ["*.mjs", "apps/web/*.mjs", "apps/web/scripts/*.mts", "apps/web/test/e2e/*.mts"],
          // tsconfigs only include .ts/.tsx; lint the web .mts scripts with the web config.
          defaultProject: "apps/web/tsconfig.json",
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        // `never` covers the `${x satisfies never}` exhaustiveness fallbacks.
        { allowNumber: true, allowBoolean: true, allowNever: true },
      ],
      eqeqeq: ["error", "always", { null: "ignore" }],
      // `catch {}` is the idiom for best-effort localStorage and JSON reads.
      "no-empty": ["error", { allowEmptyCatch: true }],
      // A closure may reference a binding that is assigned later.
      "prefer-const": ["error", { ignoreReadBeforeAssign: true }],
      // Every suppression must say why: `// eslint-disable-next-line rule -- reason`.
      "@eslint-community/eslint-comments/require-description": "error",
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      // With noUncheckedIndexedAccess, `!` is how the codebase states an
      // invariant the compiler can't see; rewriting ~1.2k of them is churn.
      "@typescript-eslint/no-non-null-assertion": "off",
      // Stylistic: flags `() => setX(1)` shorthand bodies.
      "@typescript-eslint/no-confusing-void-expression": "off",
      // Documents are JSON records keyed by id; `delete record[id]` is intended.
      "@typescript-eslint/no-dynamic-delete": "off",
      // `async` without `await` turns sync throws into rejections for
      // promise-returning APIs (MCP handlers); dropping it changes semantics.
      "@typescript-eslint/require-await": "off",
    },
  },

  {
    // Tests plus the MCP end-to-end smoke harnesses.
    files: ["**/test/**", "**/*.test.{ts,tsx}", "packages/mcp/scripts/**"],
    rules: {
      // These read JSON tool payloads and mock SDKs; `any` there is the point.
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      // Assertion labels interpolate arrays and tuples on purpose.
      "@typescript-eslint/restrict-template-expressions": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      // Teardown guards (`host?.close()`) cover a failed `beforeAll`.
      "@typescript-eslint/no-unnecessary-condition": "off",
    },
  },

  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },

  {
    files: ["apps/web/**/*.{ts,tsx,mts,mjs}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: {
      "react-hooks": reactHooks,
      "@next/next": nextPlugin,
    },
    settings: { next: { rootDir: "apps/web" } },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },

  {
    // Rendered by ImageResponse (Satori), which only understands plain <img>.
    files: ["apps/web/app/**/opengraph-image.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },

  {
    files: ["apps/web/convex/**/*.ts"],
    extends: [convexPlugin.configs.recommended],
  },
);
