// Story 19.22: nobody gains or loses anything on the day levels arrive. Every kind of person there can be, under every pair of "Who can use it" settings, before and after migration 0087.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterAll, describe, expect, it } from "vitest";
import { can, permissions, type Access, type Permission } from "@/src/identity/permissions";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_access_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "access-migrations-"));
const MIGRATION = "db/migrations/0087_access_by_module.sql";

async function withPool<T>(connectionString: string, run: (pool: Pool) => Promise<T>) {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    return await run(pool);
  } finally {
    await pool.end();
  }
}

afterAll(async () => {
  await withPool(TEST_DATABASE_URL, (p) => p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`));
  rmSync(before, { recursive: true, force: true });
});

// --- The rule as it was until 0087, written out rather than imported ---------------

type Role = "admin" | "hiring_manager" | "interviewer" | "staff";
type OpenTo = "nobody" | "admins" | "everyone" | null;
type Person = { id: string; role: Role; finance: boolean; comms: boolean; active: boolean };

const HIRING = [
  "role.manage", "candidate.view", "candidate.manage", "document.manage", "note.write_own", "application.move", "rating.set", "candidate.search", "candidate.import", "writeup.manage",
  "share_link.manage", "message.send", "record.manage", "committee_feedback.manage", "vote.record", "candidate_step.manage", "candidate.archive", "onboarding.manage",
];
const OLD: Record<Role, string[]> = {
  admin: [...HIRING, "user.manage", "access_log.read", "record.export_all", "candidate.delete", "document.erase", "portal.manage", "receipts.set_up", "receipts.move", "communications.manage", "communications.connect"],
  hiring_manager: HIRING,
  interviewer: ["candidate.view", "note.write_own", "candidate.search"],
  staff: [],
};

function couldBefore(p: Person, receipts: OpenTo, communications: OpenTo, permission: Permission): boolean {
  const admin = p.role === "admin";
  switch (permission) {
    // Held by every role, but nothing opened until the module was open to them.
    case "receipts.use":
      return receipts === "everyone" || (receipts === "admins" && admin);
    case "communications.view":
      return communications === "everyone" || (communications === "admins" && (admin || p.comms));
    case "receipts.finance":
      return p.finance;
    case "receipts.set_up":
      return admin || p.finance;
    case "communications.manage":
      return admin || p.comms;
    // New names for what was asked by role, or of whoever could view candidates.
    case "role.view_all":
    case "contact.correct_any":
      return admin;
    case "onboarding.view":
      return p.role !== "staff";
    default:
      return OLD[p.role].includes(permission);
  }
}

const PEOPLE: Person[] = (["admin", "hiring_manager", "interviewer", "staff"] as const).flatMap((role) =>
  [false, true].flatMap((finance) => [false, true].flatMap((comms) => [true, false].map((active) => ({ id: uuidv7(), role, finance, comms, active })))),
);
/** `null` is a database where the setting was never saved. */
const SETTINGS: OpenTo[] = [null, "nobody", "admins", "everyone"];

const NEW_SINCE: Permission[] = ["communications.own_job", "time_off.use", "time_off.set_up"];

describe("migration 0087", () => {
  const statements = readFileSync(MIGRATION, "utf8").split("--> statement-breakpoint").map((s) => s.replace(/^\s*--.*$/gm, "").trim());

  it("only adds to the user table, then fills in what it added", () => {
    for (const s of statements.slice(0, -1)) expect(s).toMatch(/^ALTER TABLE "user" ADD (COLUMN|CONSTRAINT)/);
    const fill = statements.at(-1)!;
    expect(fill).toMatch(/^UPDATE "user"/);
    expect([...fill.matchAll(/^\t"(\w+)" = CASE/gm)].map((m) => m[1])).toEqual(["onboarding_level", "receipts_level", "communications_level"]);
  });

  it("leaves every person with exactly what they had", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number; when: number }[] };
    const whens = parsed.entries.map((e) => e.when);
    expect(whens).toEqual([...whens].sort((a, b) => a - b));
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 87) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      for (const p of PEOPLE) {
        await pool.query(`INSERT INTO "user" (id, name, email, app_role, finance_access, communications_access, active) VALUES ($1, 'Someone', $2, $3, $4, $5, $6)`, [p.id, `${p.id}@example.org`, p.role, p.finance, p.comms, p.active]);
      }
      const old = () => pool.query(`SELECT id, name, email, app_role, finance_access, communications_access, active, updated_at FROM "user" ORDER BY id`).then((r) => r.rows);
      const was = await old();
      const set = async (table: string, to: OpenTo) => {
        await pool.query(`DELETE FROM ${table}`);
        if (to) await pool.query(`INSERT INTO ${table} (id, open_to) VALUES (1, $1)`, [to]);
      };
      let compared = 0;
      const compare = async (receipts: OpenTo, communications: OpenTo) => {
        const { rows } = await pool.query(
          `SELECT id, app_role AS "appRole", onboarding_level AS "onboardingLevel", receipts_level AS "receiptsLevel", communications_level AS "communicationsLevel", finance_access AS "financeAccess", communications_access AS "communicationsAccess" FROM "user"`,
        );
        const now = new Map(rows.map((r: Access & { id: string }) => [r.id, r]));
        for (const p of PEOPLE) {
          for (const permission of permissions) {
            // New since: a job already given to them (19.22), and time off (epic 24).
            if (NEW_SINCE.includes(permission)) continue;
            const label = JSON.stringify({ ...p, id: undefined, receipts, communications, permission });
            if (can(now.get(p.id), permission) !== couldBefore(p, receipts, communications, permission)) expect.fail(label);
            compared += 1;
          }
        }
      };

      // Once as it runs for real, then its last statement again under every other pair of settings.
      await set("receipt_settings", "everyone");
      await set("communication_settings", "admins");
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
      await compare("everyone", "admins");
      for (const receipts of SETTINGS) {
        for (const communications of SETTINGS) {
          await set("receipt_settings", receipts);
          await set("communication_settings", communications);
          await pool.query(`UPDATE "user" SET onboarding_level = 'off', receipts_level = 'off', communications_level = 'off'`);
          await pool.query(statements.at(-1)!);
          await compare(receipts, communications);
        }
      }
      expect(compared).toBe(PEOPLE.length * (permissions.length - NEW_SINCE.length) * (SETTINGS.length ** 2 + 1));
      expect(await old()).toEqual(was);
    });
  });
});
