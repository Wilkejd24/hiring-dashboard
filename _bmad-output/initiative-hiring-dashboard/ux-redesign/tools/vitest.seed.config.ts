import { defineConfig } from "vitest/config";
const R = "/home/user/hiring-dashboard";
export default defineConfig({
  root: R,
  resolve: { alias: [{ find: "@", replacement: R + "/" }] },
  test: { environment: "node", include: ["/home/user/hiring-dashboard/.data/seed/seed.test.ts"], testTimeout: 300000, setupFiles: ["/home/user/hiring-dashboard/.data/seed/env.ts"] },
});
