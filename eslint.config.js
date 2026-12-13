import eslint from "@eslint/js";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";
import vuePlugin from "eslint-plugin-vue";
import vueParser from "vue-eslint-parser";
import globals from "globals";

// Components are exported from src/vue/index.ts alone, as documented consts: TypeDoc's one .vue shim would merge two
// exported from elsewhere into one symbol. A later block setting no-restricted-syntax replaces these, so each spreads them.
const VUE_ONLY_FROM_VUE_INDEX = [
  { selector: "ImportDeclaration[source.value=/\\.vue$/]", message: "Export components from src/vue/index.ts, as documented consts." },
  { selector: "ExportNamedDeclaration[source.value=/\\.vue$/]", message: "Export components from src/vue/index.ts, as documented consts." },
  { selector: "ExportAllDeclaration[source.value=/\\.vue$/]", message: "Export components from src/vue/index.ts, as documented consts." },
];

export default [
  eslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.vue"],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsparser,
        ecmaVersion: "latest",
        sourceType: "module",
        // build 用 tsconfig は demo の .tsx を含まないので、型情報ルール用に lint 専用の設定を使う
        project: ["./tsconfig.eslint.json"],
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".vue"],
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      "@typescript-eslint": tseslint,
      vue: vuePlugin,
    },
    rules: {
      ...tseslint.configs.strict.rules,
      // One declaration per statement: TypeDoc gives every name in `export const A = 1, B = 2` the one comment above it.
      "one-var": ["error", "never"],
      // as を止める consistent-type-assertions は stylistic にしか入っていない
      ...tseslint.configs.stylistic.rules,
      ...vuePlugin.configs["flat/recommended"].rules,
      "vue/multi-word-component-names": "off",
      "preserve-caught-error": "warn",
      "no-useless-assignment": "warn",
      "no-useless-escape": "off",
      // 未定義参照は TypeScript 自身が検出する。型のみの参照 (React.FormEvent 等) を誤検出する
      "no-undef": "off",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/ban-ts-comment": "error",
      "@typescript-eslint/no-non-null-assertion": "warn",
      "@typescript-eslint/consistent-type-assertions": ["warn", { assertionStyle: "never" }],
      // 型情報を使うルール。parserOptions.project から型が供給される
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-base-to-string": "error",
      // 既存コードに違反があるため warn。0 件にしてから error に上げる
      "@typescript-eslint/array-type": "warn",
      "@typescript-eslint/no-inferrable-types": "warn",
    },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ["src/vue/index.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...VUE_ONLY_FROM_VUE_INDEX],
    },
  },
  {
    // The package root re-exports ./core with `export *`, which drops a default export: one here would be public
    // through ./core yet missing from the root and from the API reference built from it.
    files: ["src/core/index.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "ExportDefaultDeclaration", message: "./core has no default export: the package root's export * would drop it." },
        { selector: "ExportSpecifier[exported.name='default']", message: "./core has no default export: the package root's export * would drop it." },
        { selector: "ExportSpecifier[exported.value='default']", message: "./core has no default export: the package root's export * would drop it." },
        { selector: "ExportAllDeclaration[exported.name='default']", message: "./core has no default export: the package root's export * would drop it." },
        { selector: "ExportAllDeclaration[exported.value='default']", message: "./core has no default export: the package root's export * would drop it." },
        ...VUE_ONLY_FROM_VUE_INDEX,
      ],
    },
  },
  {
    // The root is ./core, whole: an export of its own could shadow one of ./core's or stand outside the API reference.
    files: ["src/index.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "ExportNamedDeclaration", message: "The package root re-exports ./core and nothing else." },
        { selector: "ExportDefaultDeclaration", message: "The package root re-exports ./core and nothing else." },
        { selector: "ExportAllDeclaration[source.value!='./core/index']", message: "The package root re-exports ./core and nothing else." },
        { selector: "ExportAllDeclaration[exported]", message: "The package root re-exports ./core and nothing else." },
        { selector: "ExportAllDeclaration[exportKind='type']", message: "The package root re-exports ./core and nothing else." },
        ...VUE_ONLY_FROM_VUE_INDEX,
      ],
    },
  },
  {
    // The ./engine entries are agentcalc, documented by agentcalc's reference; an export of their own would be in neither.
    files: ["src/engine/publicApi.ts", "src/engine/publicCustomFunctions.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "ExportNamedDeclaration", message: "An ./engine entry re-exports agentcalc whole and nothing else." },
        { selector: "ExportDefaultDeclaration", message: "An ./engine entry re-exports agentcalc whole and nothing else." },
        { selector: "ExportAllDeclaration[exported]", message: "An ./engine entry re-exports agentcalc whole and nothing else." },
        {
          selector: "ExportAllDeclaration[source.value!=/^agentcalc(\\/custom-functions)?$/]",
          message: "An ./engine entry re-exports agentcalc whole and nothing else.",
        },
        ...VUE_ONLY_FROM_VUE_INDEX,
      ],
    },
  },
  {
    // TypeDoc reads every .vue file through one shim, so two components exported by name, from a .vue file or from
    // a local list, become one symbol and the second's missing comment goes unnoticed; a const is a symbol of its own.
    files: ["src/vue/index.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "ExportNamedDeclaration[source.value=/\\.vue$/]", message: "Import the component and export a documented const alias of it." },
        { selector: "ExportAllDeclaration[source.value=/\\.vue$/]", message: "Import the component and export a documented const alias of it." },
        {
          selector: "ExportNamedDeclaration[source=null][declaration=null]",
          message: "Export a documented const declaration rather than a local export list.",
        },
      ],
    },
  },
  {
    ignores: ["dist/**", "node_modules/**"],
  },
];
