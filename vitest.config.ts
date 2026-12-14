import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL(".", import.meta.url)) },
      // `worker.ts` imports the OpenNext build output, which tests do not build.
      {
        find: /^\.\/\.open-next\/worker\.js$/,
        replacement: fileURLToPath(new URL("./tests/integration/stubs/open-next-worker.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup-env.ts"],
    // The files share one local database.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
