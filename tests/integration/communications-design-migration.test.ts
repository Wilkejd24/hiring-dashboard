// Story 22.7: migration 0084 copies design work from the plan's items to their requests, in every state. Every person and event is made up.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "./test-env";

const SCRATCH = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_design_migration`;
const url = (() => {
  const u = new URL(TEST_DATABASE_URL);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
const before = mkdtempSync(path.join(tmpdir(), "design-migrations-"));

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

const ME = "0193e0a0-0000-7000-8000-0000000000c1";
const id = (n: number) => `0193e0a0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SLIDES = "01940000-0000-7000-8000-000000007805";
const brief = (title: string, touched: string[] = []) => ({ placeIds: [SLIDES], touched, values: { title, finalized: true, content: "Words", firstDraftOn: "2027-01-20", finalOn: "2027-01-22", sizes: [], bleeds: false, audience: "", inspiration: "", description: "Bright", fileTypes: [], stockPhotos: null } });

describe("migration 0084", () => {
  it("adds and copies, and drops nothing", () => {
    const text = readFileSync("db/migrations/0084_communication_design_work.sql", "utf8");
    const statements = text.split("--> statement-breakpoint").map((s) => s.replace(/^\s*--.*$/gm, "").trim());
    for (const s of statements) expect(s).toMatch(/^(CREATE TABLE|ALTER TABLE "communication_design_work" ADD|INSERT INTO "communication_(request|job|design_work)"|UPDATE "communication_job" j SET "done_on")/);
  });

  it("carries every design to its request, making one where there was none", async () => {
    cpSync("db/migrations", before, { recursive: true });
    const journal = path.join(before, "meta", "_journal.json");
    const parsed = JSON.parse(readFileSync(journal, "utf8")) as { entries: { idx: number; when: number }[] };
    expect(parsed.entries.find((e) => e.idx === 84)?.when).toBe(1801000000000);
    writeFileSync(journal, JSON.stringify({ ...parsed, entries: parsed.entries.filter((e) => e.idx < 84) }));
    await withPool(TEST_DATABASE_URL, async (p) => {
      await p.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
      await p.query(`CREATE DATABASE ${SCRATCH}`);
    });
    await withPool(url, async (pool) => {
      await migrate(drizzle({ client: pool }), { migrationsFolder: before });
      await pool.query(`INSERT INTO "user" (id, name, email, app_role) VALUES ('${ME}', 'Sam Staff', 'sam@example.org', 'staff')`);
      const item = async (n: number, title: string, ongoing = false) => {
        await pool.query(`INSERT INTO communication_item (id, title, level, event_date, ongoing_start, ongoing_weeks, owner_id, created_by, dated_on, notes) VALUES ($1, $2, 3, $3, $4, $5, '${ME}', '${ME}', '2027-01-01', 'Private')`, [id(n), title, ongoing ? null : "2027-02-05", ongoing ? "2027-02-01" : null, ongoing ? 4 : null]);
        await pool.query(`INSERT INTO communication_item_place (id, item_id, place_id, owner_id) VALUES ($1, $2, '${SLIDES}', '${ME}')`, [id(n + 100), id(n)]);
        await pool.query(`INSERT INTO communication_item_date (id, item_place_id, day) VALUES ($1, $2, '2027-01-24'), ($3, $2, '2027-01-31')`, [id(n + 200), id(n + 100), id(n + 300)]);
      };
      const design = (n: number, itemN: number, state: string, title: string, on: string | null, touched: string[] = [], made = "2027-01-02T12:00:00Z") =>
        pool.query(`INSERT INTO communication_design (id, item_id, state, sent_on, first_draft_on, final_on, brief, created_by, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, '${ME}', $8, '2027-01-11T03:00:00Z')`, [id(n), id(itemN), state, on, on && "2027-01-20", on && "2027-01-22", brief(title, touched), made]);
      const request = (n: number, itemN: number | null, at = "2027-01-01T00:00:00Z") => pool.query(`INSERT INTO communication_request (id, requested_by, what, state, item_id, created_at) VALUES ($1, '${ME}', 'Asked', $2, $3, $4)`, [id(n), itemN ? "accepted" : "new", itemN && id(itemN), at]);

      // Without a request: one in each state, one of them ongoing. An earlier design on the same item is left behind.
      const states = ["to_send", "with_design", "draft_back", "approved"];
      for (const [i, state] of states.entries()) {
        await item(11 + i, state, i === 0);
        await design(21 + i, 11 + i, state, state, state === "to_send" ? null : "2027-01-10");
      }
      await design(29, 14, "to_send", "older", null, [], "2027-01-01T12:00:00Z");
      // With a request, and with one that already has a design job, open or done.
      await item(15, "asked");
      await request(35, 15);
      await request(36, 15, "2027-01-05T00:00:00Z");
      await design(25, 15, "to_send", "asked", null, ["finalOn"]);
      await item(16, "has a job");
      await request(37, 16);
      await design(26, 16, "approved", "has a job", "2027-01-10");
      await item(17, "job done");
      await request(38, 17);
      await design(27, 17, "with_design", "job done", "2027-01-10");
      await pool.query(`INSERT INTO communication_job (id, request_id, kind, owner_id, due_on, done_on) VALUES ($1, $2, 'design', '${ME}', '2027-01-15', NULL), ($3, $4, 'design', '${ME}', NULL, '2027-01-12')`, [id(47), id(37), id(48), id(38)]);
      // Back without a day it was sent, as one made by the church itself was.
      await item(19, "made here");
      await design(30, 19, "draft_back", "made here", null);
      // No design at all.
      await item(18, "none");
      await request(39, null);

      const rows = (q: string) => pool.query(q).then((r) => r.rows);
      const old = async () => [await rows("SELECT * FROM communication_design ORDER BY id"), await rows("SELECT * FROM communication_item ORDER BY id")];
      const was = await old();
      const askedBefore = await rows("SELECT * FROM communication_request ORDER BY id");
      await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });

      expect(await old()).toEqual(was);
      const asked = await rows("SELECT * FROM communication_request ORDER BY id");
      // The one thing since: a place for the deadlines it was sent under (0090), empty.
      expect(asked.filter((r) => askedBefore.some((b) => b.id === r.id))).toEqual(askedBefore.map((r) => ({ ...r, deadlines: null })));
      const made = asked.filter((r) => !askedBefore.some((b) => b.id === r.id));
      expect(made.map((r) => [r.what, r.state, r.item_id, r.answers.when, r.answer_seen_at !== null])).toEqual([...states.map((s, i) => [s, "accepted", id(11 + i), i === 0 ? "none" : "date", true]), ["made here", "accepted", id(19), "date", true]]);
      expect(JSON.stringify(made)).not.toContain("Private");

      const now = await rows(`SELECT i.title, r.id AS request, j.id AS job, j.due_on::text AS due, j.done_on::text AS done, w.sent_on::text AS sent, w.brief FROM communication_design_work w JOIN communication_job j ON j.id = w.job_id JOIN communication_request r ON r.id = j.request_id JOIN communication_item i ON i.id = r.item_id ORDER BY i.id`);
      const short = now.map((r) => [r.title, r.due, r.done, r.sent]);
      expect(short).toEqual([
        // Nobody chose a day, so the day before it first goes out.
        ["to_send", "2027-01-23", null, null],
        ["with_design", "2027-01-22", null, "2027-01-10"],
        ["draft_back", "2027-01-22", null, "2027-01-10"],
        // 3:00 in the morning on the 11th in UTC is still the 10th at church.
        ["approved", "2027-01-22", "2027-01-10", "2027-01-10"],
        ["asked", "2027-01-22", null, null],
        ["has a job", "2027-01-15", "2027-01-10", "2027-01-10"],
        ["job done", null, "2027-01-12", "2027-01-10"],
        ["made here", "2027-01-23", null, "2027-01-10"],
      ]);
      // The brief as it was, the newest one, on the first request.
      expect(now.map((r) => r.brief)).toEqual([...states.map((s) => brief(s)), brief("asked", ["finalOn"]), brief("has a job"), brief("job done"), brief("made here")]);
      expect(now[4].request).toBe(id(35));
      expect(now[5].job).toBe(id(47));
      expect((await rows("SELECT count(*)::int AS n FROM communication_job"))[0].n).toBe(8);
    });
  });
});
