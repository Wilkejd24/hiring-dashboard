// E05-REQ-16: the starter templates a freshly migrated database holds.

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { STARTER_TEMPLATES } from "@/src/comms/starter-templates";
import { TEST_DATABASE_URL } from "./test-env";

describe("E05-REQ-16: a freshly migrated database holds the five starter templates", () => {
  const DB = `hiring_dashboard_messages_seed_${process.pid}`;
  const url = (() => {
    const u = new URL(TEST_DATABASE_URL);
    u.pathname = `/${DB}`;
    return u.toString();
  })();

  it("matches src/comms/starter-templates.ts exactly", async () => {
    // A FORCE drop terminates any backend still attached; an idle pg client that
    // receives that 57P01 emits 'error', which must not become an unhandled error.
    const ignoreTerminated = () => {};
    const admin = new Pool({ connectionString: TEST_DATABASE_URL });
    admin.on("error", ignoreTerminated);
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${DB}`);
      const pool = new Pool({ connectionString: url });
      pool.on("error", ignoreTerminated);
      try {
        await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
        const { rows } = await pool.query(
          "SELECT id, name, kind::text AS kind, subject, body, retired_at, created_by FROM message_template ORDER BY id",
        );
        // The Welcome and Welcome reminder templates (Epic 8) are added by the app on first use, not by a migration (ensureWelcomeTemplateTx).
        expect(rows).toEqual(STARTER_TEMPLATES.filter((t) => t.kind !== "welcome" && t.kind !== "welcome_reminder").map((t) => ({ ...t, retired_at: null, created_by: null })));
      } finally {
        await pool.end();
      }
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      await admin.end();
    }
  }, 60_000);
});
