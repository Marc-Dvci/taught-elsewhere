import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/", "shelves/", "vendor/", "coverage/", ".test-build-*/", "node_modules/"] },
  js.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { eqeqeq: "error", "no-var": "error", "prefer-const": "error", "no-unused-vars": ["error", { ignoreRestSiblings: true }] },
  },
];
