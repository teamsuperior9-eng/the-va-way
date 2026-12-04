import { defineConfig } from "vitest/config";

// `npm run test:functions`: the server functions (functions/) running on the emulators: email and Stripe.
export default defineConfig({
  test: { include: ["functions/test/**/*.test.ts"], fileParallelism: false, testTimeout: 120000, hookTimeout: 30000 },
});
