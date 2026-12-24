// Seeds a local database with made-up data for scripts/perf/measure.mjs. Not part of `npm test`.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  root,
  resolve: { alias: [{ find: "@", replacement: root.replace(/\/$/, "") }] },
  test: {
    environment: "node",
    include: ["scripts/perf/*.seed.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup-env.ts"],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
