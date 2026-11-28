import { defineConfig } from "vitest/config";

// `npm run test:rules`: firestore.rules and storage.rules against the emulators.
export default defineConfig({
  test: { include: ["rules/**/*.test.ts"], fileParallelism: false, testTimeout: 20000, hookTimeout: 30000 },
});
