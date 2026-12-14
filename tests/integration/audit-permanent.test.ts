import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as access from "@/src/access";
import * as accessLog from "@/src/access/access-log";
import * as audit from "@/src/core/audit";
import { getDb } from "@/src/platform/db";
import { addUser, auditEvents, resetDatabase } from "./helpers";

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

  it("the database refuses UPDATE", async () => {
    const error = await databaseError(getDb().execute(sql`UPDATE audit_event SET action = 'user.forged'`));
    expect(error.message).toMatch(/audit_event is append-only: UPDATE/);
    expect(error.code).toBe("42501");
    expect((await auditEvents())[0].action).toBe("user.viewed");
  });

  it("the database refuses DELETE", async () => {
    const error = await databaseError(getDb().execute(sql`DELETE FROM audit_event`));
    expect(error.message).toMatch(/audit_event is append-only: DELETE/);
    expect(await auditEvents()).toHaveLength(1);
  });

  it("the app exports no way to edit or delete events", () => {
    for (const mod of [access, accessLog, audit]) {
      for (const name of Object.keys(mod)) expect(name).not.toMatch(/update|delete|remove|edit|purge/i);
    }
  });
});
