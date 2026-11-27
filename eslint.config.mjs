import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    // eve build output and dev state.
    ".eve/**",
    ".output/**",
    // Vendored agent skill examples, not app code.
    ".claude/**",
    ".agents/**",
  ]),
]);
