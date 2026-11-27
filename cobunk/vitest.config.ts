import { defineConfig } from "vitest/config";

// `npm test`: the app's pure functions. The Firestore rules have their own run (`npm run test:rules`).
export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
