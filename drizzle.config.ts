import { defineConfig } from "drizzle-kit";
import { connectionStringFor } from "./src/platform/connection";

// `db:generate` needs no database; `db:migrate` reads DATABASE_URL.
const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/core/schema.ts", "./src/hiring/schema.ts"],
  out: "./db/migrations",
  ...(url ? { dbCredentials: { url: connectionStringFor(url) } } : {}),
  strict: true,
  verbose: true,
});
