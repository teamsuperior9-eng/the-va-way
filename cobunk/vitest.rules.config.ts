import { defineConfig } from "vitest/config";

// `npm run test:rules`: firestore.rules against the Firestore emulator.
export default defineConfig({
  test: { include: ["rules/**/*.test.ts"], fileParallelism: false, testTimeout: 20000, hookTimeout: 30000 },
});
