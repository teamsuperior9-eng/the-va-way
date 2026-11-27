import { defineConfig } from "vitest/config";

// `npm run test:mail`: the sendMail function (functions/) running on the emulators.
export default defineConfig({
  test: { include: ["functions/test/**/*.test.ts"], fileParallelism: false, testTimeout: 40000, hookTimeout: 30000 },
});
