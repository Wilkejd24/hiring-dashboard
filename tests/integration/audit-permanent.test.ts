import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as access from "@/data/access";
import * as accessLog from "@/data/access/access-log";
import * as audit from "@/data/core/audit";
import { getDb } from "@/data/platform/db";
import { addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";
import { TEST_APP_ROLE } from "./test-env";

/** The Postgres error under Drizzle's "Failed query" wrapper. */
async function databaseError(query: Promise<unknown>): Promise<{ message: string; code?: string }> {
  try {
    await query;
  } catch (error) {
    const cause = (error as { cause?: { message: string; code?: string } }).cause;
    return cause ?? (error as { message: string });
  }
  throw new Error("the database accepted the change");
}

describe("audit events are permanent (INV-9)", () => {
  beforeEach(async () => {
    await resetDatabase();
    const admin = await addUser({ email: "a@example.org", appRole: "admin" });
    await audit.recordAuditEvent(getDb(), {
      actorUserId: admin.id,
      action: "user.viewed",
      outcome: "allowed",
      recordType: "user",
      recordId: admin.id,
    });
  });

  // The trigger holds even for the owner role (which the app no longer signs in as).
  it("the database refuses UPDATE, even by the owner", async () => {
    const error = await databaseError(ownerDb().execute(sql`UPDATE audit_event SET action = 'user.forged'`));
    expect(error.message).toMatch(/audit_event is append-only: UPDATE/);
    expect(error.code).toBe("42501");
    expect((await auditEvents())[0].action).toBe("user.viewed");
  });

  it("the database refuses DELETE, even by the owner", async () => {
    const error = await databaseError(ownerDb().execute(sql`DELETE FROM audit_event`));
    expect(error.message).toMatch(/audit_event is append-only: DELETE/);
    expect(await auditEvents()).toHaveLength(1);
  });

  it("the app exports no way to edit or delete events", () => {
    for (const mod of [access, accessLog, audit]) {
      for (const name of Object.keys(mod)) expect(name).not.toMatch(/update|delete|remove|edit|purge/i);
    }
  });
});

/** Privileges of the app role on one table, from the catalog. */
const PRIVILEGES = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"] as const;

describe("the app's database role (INV-9, AD-12 launch check)", () => {
  beforeEach(async () => {
    await resetDatabase();
    const admin = await addUser({ email: "a@example.org", appRole: "admin" });
    await audit.recordAuditEvent(getDb(), {
      actorUserId: admin.id,
      action: "user.viewed",
      outcome: "allowed",
      recordType: "user",
      recordId: admin.id,
    });
  });

  it("the suite's app pool signs in as hiring_app, not the owner", async () => {
    const { rows } = await getDb().execute<{ who: string }>(sql`SELECT current_user AS who`);
    expect(rows[0].who).toBe(TEST_APP_ROLE);
  });

  it.each([
    ["TRUNCATE", sql`TRUNCATE audit_event`],
    ["UPDATE", sql`UPDATE audit_event SET action = 'user.forged'`],
    ["DELETE", sql`DELETE FROM audit_event`],
    ["DISABLE TRIGGER", sql`ALTER TABLE audit_event DISABLE TRIGGER audit_event_append_only`],
    ["DROP TRIGGER", sql`DROP TRIGGER audit_event_append_only ON audit_event`],
  ])("the app role is refused %s on audit_event", async (_name, statement) => {
    const error = await databaseError(getDb().execute(statement));
    expect(error.code).toBe("42501");
    expect(error.message).toMatch(/permission denied|must be owner/);
    const events = await auditEvents();
    expect(events).toHaveLength(1);
    expect(events[0].action).toBe("user.viewed");
  });

  it("the app role reads and adds audit events", async () => {
    const { rows } = await getDb().execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM audit_event`);
    expect(rows[0].n).toBe(1);
  });

  it("catalog: every public table grants full DML except audit_event (SELECT, INSERT) and application_vote (no UPDATE); the role owns nothing", async () => {
    // A new table without the grant (or a new append-only table without its revoke) fails here.
    const tables = await ownerDb().execute<{ name: string; owner: string; granted: string[] }>(sql`
      SELECT c.relname AS name, pg_get_userbyid(c.relowner) AS owner,
        ARRAY(SELECT p FROM unnest(${`{${PRIVILEGES.join(",")}}`}::text[]) AS p WHERE has_table_privilege(${TEST_APP_ROLE}, c.oid, p)) AS granted
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY 1`);
    expect(tables.rows.length).toBeGreaterThan(10);
    // Story 4.1's table is covered by the default privileges like every other.
    expect(tables.rows.map((t) => t.name)).toContain("intake_attempt");
    // Story 4.2's table too.
    expect(tables.rows.map((t) => t.name)).toContain("applicant_link");
    // Story 3.4's tables.
    expect(tables.rows.map((t) => t.name)).toEqual(expect.arrayContaining(["committee_feedback", "application_vote"]));
    // Story 4.3's tables too.
    for (const name of ["candidate_step", "step_submission", "application_form_answer"]) expect(tables.rows.map((t) => t.name)).toContain(name);
    // Story 4.4's table too.
    expect(tables.rows.map((t) => t.name)).toContain("assessment_result");
    for (const t of tables.rows) {
      expect(t.owner, t.name).not.toBe(TEST_APP_ROLE);
      // Story 3.4 (migration 0023): votes are appended, never updated; E06 still deletes them.
      const expected =
        t.name === "audit_event" ? ["SELECT", "INSERT"] : t.name === "application_vote" ? ["SELECT", "INSERT", "DELETE"] : ["SELECT", "INSERT", "UPDATE", "DELETE"];
      expect(t.granted, t.name).toEqual(expected);
    }

    const owned = await ownerDb().execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = ${TEST_APP_ROLE}`,
    );
    expect(owned.rows[0].n).toBe(0);
    const role = await ownerDb().execute<{ rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean; rolbypassrls: boolean }>(
      sql`SELECT rolsuper, rolcreaterole, rolcreatedb, rolbypassrls FROM pg_roles WHERE rolname = ${TEST_APP_ROLE}`,
    );
    expect(role.rows[0]).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolbypassrls: false });
  });

  it("default privileges: a table a later migration adds is granted without a new GRANT", async () => {
    await ownerDb().execute(sql`CREATE TABLE test_later_table (id integer)`);
    try {
      for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const r = await ownerDb().execute<{ ok: boolean }>(sql`SELECT has_table_privilege(${TEST_APP_ROLE}, 'public.test_later_table', ${p}) AS ok`);
        expect(r.rows[0].ok, p).toBe(true);
      }
    } finally {
      await ownerDb().execute(sql`DROP TABLE test_later_table`);
    }
  });
});
