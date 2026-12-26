import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { user } from "@/data/core/schema";
import { ensureFirstAdmin, nameFromEmail } from "@/data/identity/first-admin";
import { requestSignInLink, SIGN_IN_CONFIRMATION } from "@/data/identity/sign-in";
import { getDb } from "@/data/platform/db";
import { addUser, auditEvents, clearEmails, readEmails, resetDatabase } from "./helpers";

describe("E01-REQ-07 first admin", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
  });
  afterEach(() => {
    delete process.env.FIRST_ADMIN_EMAIL;
  });

  it("creates one active admin from FIRST_ADMIN_EMAIL when there are no users", async () => {
    expect(await ensureFirstAdmin(getDb(), "  Hiring.Manager@Example.org ")).toBe(true);
    const rows = await getDb().select().from(user);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: "hiring.manager@example.org",
      name: "Hiring Manager",
      appRole: "admin",
      active: true,
    });
    // UUID v7
    expect(rows[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("creates no second admin on repeated or concurrent starts", async () => {
    await Promise.all(Array.from({ length: 5 }, () => ensureFirstAdmin(getDb(), "admin@example.org")));
    expect(await ensureFirstAdmin(getDb(), "admin@example.org")).toBe(false);
    expect(await getDb().select().from(user)).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "user.created")).toHaveLength(1);
  });

  it("retro A9: the first admin's creation records one user.created event naming the new admin", async () => {
    process.env.FIRST_ADMIN_EMAIL = "Hiring.Manager@Example.org";
    await requestSignInLink({ email: "hiring.manager@example.org" }, new Headers());
    const [admin] = await getDb().select().from(user);
    expect(await auditEvents()).toEqual([
      expect.objectContaining({
        actorUserId: null,
        action: "user.created",
        outcome: "allowed",
        recordType: "user",
        recordId: admin.id,
        details: { email: "hiring.manager@example.org", name: "Hiring Manager", appRole: "admin", source: "first_admin" },
      }),
    ]);
  });

  it("creating nobody records nothing", async () => {
    await addUser({ email: "someone@example.org" });
    await ensureFirstAdmin(getDb(), "admin@example.org");
    await ensureFirstAdmin(getDb(), undefined);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("creates nobody once any user exists", async () => {
    await addUser({ email: "someone@example.org" });
    expect(await ensureFirstAdmin(getDb(), "admin@example.org")).toBe(false);
    expect(await getDb().select().from(user).where(eq(user.email, "admin@example.org"))).toHaveLength(0);
  });

  it("creates nobody when the setting is unset or not an email, and sign-in still answers", async () => {
    expect(await ensureFirstAdmin(getDb(), undefined)).toBe(false);
    expect(await ensureFirstAdmin(getDb(), "not-an-email")).toBe(false);
    const result = await requestSignInLink({ email: "admin@example.org" }, new Headers());
    expect(result).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
    expect(await getDb().select().from(user)).toHaveLength(0);
    expect(await readEmails()).toHaveLength(0);
  });

  it("runs before a link request, so the first admin can sign in straight away", async () => {
    process.env.FIRST_ADMIN_EMAIL = "admin@example.org";
    await requestSignInLink({ email: "admin@example.org" }, new Headers());
    const rows = await getDb().select().from(user);
    expect(rows).toHaveLength(1);
    expect(rows[0].appRole).toBe("admin");
    const emails = await readEmails();
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toBe("admin@example.org");
  });

  it("derives a readable name from the address", () => {
    expect(nameFromEmail("jane.doe@example.org")).toBe("Jane Doe");
    expect(nameFromEmail("pastor@example.org")).toBe("Pastor");
  });
});
