import path from "node:path";
import { defineConfig } from "vitest/config";

// `npm test`: the pure functions of the app and of its server code (functions/). The Firestore rules have their own run (`npm run test:rules`).
export default defineConfig({
  test: { include: ["src/**/*.test.ts", "functions/src/**/*.test.ts"] },
  // The app's "@/..." imports (tsconfig paths).
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
