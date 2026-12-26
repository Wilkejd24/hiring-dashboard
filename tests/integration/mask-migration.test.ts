import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { maskEmail } from "@/data/core/mask";
import { resetDatabase } from "./helpers";
import { TEST_DATABASE_URL } from "./test-env";

/**
 * Story 6.3, launch-check item 4 (Epic 1 retro A11, hiring manager Q3 2026-12-14):
 * migration 0010 masks the full typed addresses older `sign_in.refused` rows hold,
 * records one `audit_event.redacted` event with the count, and leaves the
 * append-only trigger on. Global setup already applied it to an empty table, so
 * this test re-runs its SQL, as the owner, on rows shaped like the old ones.
 */
const MIGRATION = readFileSync("db/migrations/0010_mask_sign_in_addresses.sql", "utf8");

const OLD_TYPED = ["  Jane.Doe@Example.ORG ", "x@y@church.org", "no-at-sign", "@bare.org", "sam@example.org", "a***b@example.org"];

let owner: Client;

async function insert(action: string, details: Record<string, unknown>): Promise<string> {
  const { rows } = await owner.query<{ id: string }>(
    `INSERT INTO audit_event (id, action, outcome, record_type, details)
     VALUES (gen_random_uuid(), $1, 'refused', 'user', $2) RETURNING id`,
    [action, JSON.stringify(details)],
  );
  return rows[0].id;
}

async function detailsOf(id: string): Promise<Record<string, unknown>> {
  const { rows } = await owner.query<{ details: Record<string, unknown> }>("SELECT details FROM audit_event WHERE id = $1", [id]);
  return rows[0].details;
}

async function runMigration() {
  await owner.query("BEGIN");
  try {
    for (const statement of MIGRATION.split("--> statement-breakpoint")) await owner.query(statement);
    await owner.query("COMMIT");
  } catch (error) {
    await owner.query("ROLLBACK");
    throw error;
  }
}

async function redactedEvents() {
  const { rows } = await owner.query<{ id: string; actor_user_id: string | null; outcome: string; record_type: string; details: Record<string, unknown> }>(
    "SELECT id, actor_user_id, outcome, record_type, details FROM audit_event WHERE action = 'audit_event.redacted'",
  );
  return rows;
}

beforeAll(async () => {
  owner = new Client({ connectionString: TEST_DATABASE_URL });
  await owner.connect();
});

afterAll(async () => {
  await owner.end();
});

beforeEach(async () => {
  await resetDatabase();
});

describe("migration 0010 masks older typed sign-in addresses (A11, Q3)", () => {
  it("masks each older address the way new rows are masked, and nothing else", async () => {
    const old = await Promise.all(
      OLD_TYPED.map((email) => insert("sign_in.refused", { reason: "unknown_or_inactive_email", email })),
    );
    const alreadyMasked = await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "j***@example.org" });
    const otherAction = await insert("user.created", { email: "admin@church.org", source: "first_admin" });
    const otherReason = await insert("sign_in.refused", { reason: "inactive_user" });

    await runMigration();

    for (const [i, id] of old.entries()) {
      expect(await detailsOf(id)).toEqual({ reason: "unknown_or_inactive_email", email: maskEmail(OLD_TYPED[i]) });
    }
    expect((await detailsOf(old[0])).email).toBe("j***@example.org");
    expect((await detailsOf(old[1])).email).toBe("x***@church.org");
    expect((await detailsOf(old[2])).email).toBe("***");
    expect((await detailsOf(old[3])).email).toBe("***@bare.org");
    expect((await detailsOf(old[5])).email).toBe("a***@example.org");
    expect(await detailsOf(alreadyMasked)).toEqual({ reason: "unknown_or_inactive_email", email: "j***@example.org" });
    expect(await detailsOf(otherAction)).toEqual({ email: "admin@church.org", source: "first_admin" });
    expect(await detailsOf(otherReason)).toEqual({ reason: "inactive_user" });
  });

  it("records one system event with the count, ids and counts only", async () => {
    await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "a@example.org" });
    await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "b@example.org" });

    await runMigration();

    const events = await redactedEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actor_user_id: null,
      outcome: "allowed",
      record_type: "audit_event",
      details: { reason: "sign_in_address_masked", count: 2, actor: "system" },
    });
    // UUID v7, like every other id (consistency conventions).
    expect(events[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("a second run masks nothing more and records a count of 0", async () => {
    await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "a@example.org" });
    await runMigration();
    await runMigration();
    expect((await redactedEvents()).map((e) => e.details.count).sort()).toEqual([0, 1]);
  });

  it("the append-only trigger is back on afterwards (INV-9)", async () => {
    await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "a@example.org" });
    await runMigration();

    const { rows } = await owner.query<{ tgenabled: string }>(
      "SELECT tgenabled FROM pg_trigger WHERE tgname = 'audit_event_append_only'",
    );
    expect(rows).toEqual([{ tgenabled: "O" }]);
    await expect(owner.query("UPDATE audit_event SET action = 'user.forged'")).rejects.toThrow(/append-only: UPDATE/);
    await expect(owner.query("DELETE FROM audit_event")).rejects.toThrow(/append-only: DELETE/);
  });

  it("a failure inside the migration rolls back: nothing masked, no event, trigger still on", async () => {
    const id = await insert("sign_in.refused", { reason: "unknown_or_inactive_email", email: "a@example.org" });
    // Make the migration's own last write fail: refuse the redacted event's insert.
    await owner.query(`CREATE FUNCTION pg_temp.refuse_redacted() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action = 'audit_event.redacted' THEN RAISE EXCEPTION 'test refusal'; END IF; RETURN NEW; END $$`);
    await owner.query("CREATE TRIGGER refuse_redacted BEFORE INSERT ON audit_event FOR EACH ROW EXECUTE FUNCTION pg_temp.refuse_redacted()");
    try {
      await expect(runMigration()).rejects.toThrow(/test refusal/);
    } finally {
      await owner.query("DROP TRIGGER refuse_redacted ON audit_event");
    }

    expect(await detailsOf(id)).toEqual({ reason: "unknown_or_inactive_email", email: "a@example.org" });
    expect(await redactedEvents()).toEqual([]);
    const { rows } = await owner.query<{ tgenabled: string }>("SELECT tgenabled FROM pg_trigger WHERE tgname = 'audit_event_append_only'");
    expect(rows).toEqual([{ tgenabled: "O" }]);
    await expect(owner.query("UPDATE audit_event SET action = 'user.forged'")).rejects.toThrow(/append-only: UPDATE/);
  });
});
