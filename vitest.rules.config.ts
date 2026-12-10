import { defineConfig } from "vitest/config";

// Security rules tests. Run through `npm run test:rules`, which starts the
// Firestore emulator first.
export default defineConfig({
  test: {
    include: ["tests/rules/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
