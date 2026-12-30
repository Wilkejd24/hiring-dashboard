import { defineConfig } from "drizzle-kit";
import { connectionStringFor } from "./data/platform/connection";

// `db:generate` needs no database. drizzle-kit commands that need one read DATABASE_URL;
// `npm run db:migrate` is the checked runner (scripts/migrate.ts), not drizzle-kit.
const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: ["./data/core/schema.ts", "./data/core/portal-schema.ts", "./data/hiring/schema.ts", "./data/comms/schema.ts", "./data/receipts/schema.ts", "./data/receipts/settings-schema.ts", "./data/receipts/chart-schema.ts", "./data/receipts/receipt-schema.ts", "./data/receipts/trip-schema.ts", "./data/receipts/hand-in-schema.ts", "./data/communications/schema.ts", "./data/communications/planning-center-schema.ts", "./data/communications/attachment-schema.ts", "./data/time-off/schema.ts", "./data/offboarding/schema.ts", "./data/offboarding/run-schema.ts"],
  out: "./db/migrations",
  ...(url ? { dbCredentials: { url: connectionStringFor(url) } } : {}),
  strict: true,
  verbose: true,
});
