import { defineConfig } from "drizzle-kit";
import { connectionStringFor } from "./src/platform/connection";

// `db:generate` needs no database. drizzle-kit commands that need one read DATABASE_URL;
// `npm run db:migrate` is the checked runner (scripts/migrate.ts), not drizzle-kit.
const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/core/schema.ts", "./src/core/portal-schema.ts", "./src/hiring/schema.ts", "./src/comms/schema.ts", "./src/receipts/schema.ts", "./src/receipts/settings-schema.ts", "./src/receipts/chart-schema.ts", "./src/receipts/receipt-schema.ts", "./src/receipts/trip-schema.ts", "./src/receipts/hand-in-schema.ts", "./src/communications/schema.ts", "./src/communications/planning-center-schema.ts", "./src/communications/attachment-schema.ts", "./src/time-off/schema.ts"],
  out: "./db/migrations",
  ...(url ? { dbCredentials: { url: connectionStringFor(url) } } : {}),
  strict: true,
  verbose: true,
});
