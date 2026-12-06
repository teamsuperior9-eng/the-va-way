import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "functions/lib/**", "functions/node_modules/**", ".firebase/**", "mobile/app/**", "mobile/.next/**", "mobile/out/**", "mobile/out-partner/**", "android/**", "ios/**", "partner-app/**"]),
]);
