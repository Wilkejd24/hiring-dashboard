// Made-up hiring data in the size of a small church's real use. Every person here is invented (example.org).
// Uses only operations that exist on 22 December too, so the same file seeds both states.
import { writeFile } from "node:fs/promises";
import { it } from "vitest";
import { writeNote } from "@/data/access/notes";
import { recordHire } from "@/data/access/moves";
import { sql } from "drizzle-orm";
import { actorFor, addCandidateOk, addUser, openRole, ownerDb, resetDatabase, signIn } from "../../tests/integration/helpers";

it("seeds hiring", async () => {
  await resetDatabase();
  const admin = await addUser({ email: "perf-admin@example.org", name: "Ada Admin", appRole: "admin" });
  const actor = actorFor(admin);
  for (let i = 1; i <= 5; i++) await addUser({ email: `perf-interviewer${i}@example.org`, name: `Iris Interviewer${i}`, appRole: "interviewer" });
  // On 22 December there was no "staff" role yet: its database refuses the first, and the rest are left out.
  for (let i = 1; i <= 6; i++) {
    const added = await addUser({ email: `perf-staff${i}@example.org`, name: `Sol Staff${i}`, appRole: "staff" as never }).catch((error) => {
      if (i > 1) throw error;
      return null;
    });
    if (!added) break;
  }
  await addUser({ email: "perf-manager@example.org", name: "Harper Manager" });

  const roles: { id: string; applications: string[] }[] = [];
  for (const title of ["Youth Pastor", "Worship Director", "Office Manager", "Kids Coordinator", "Facilities Lead"]) {
    const role = await openRole(actor, title);
    const applications: string[] = [];
    for (let n = 1; n <= 12; n++) {
      applications.push(await addCandidateOk(actor, role.id, { name: `Person ${title.split(" ")[0]}${n}`, email: `p${roles.length}-${n}@example.org` }));
    }
    roles.push({ id: role.id, applications });
  }
  for (const role of roles) {
    for (const id of role.applications.slice(0, 4)) {
      const done = await writeNote(actor, id, { body: "Spoke on the phone; a warm, clear answer about the role.", mentions: [] });
      if (!done.ok) throw new Error(done.error.message);
    }
  }
  // Two new hires, so Home's Onboarding card has something to count.
  const start = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  for (const id of roles[4].applications.slice(0, 2)) {
    const done = await recordHire(actor, id, { reason: "Vote", startDate: start });
    if (!done.ok) throw new Error(done.error.message);
  }
  // Absent from the copy run against 22 December, which has no modules.
  const modules = import.meta.glob<{ seedModules: () => Promise<void> }>("./modules.ts");
  for (const load of Object.values(modules)) await (await load()).seedModules();
  await ownerDb().execute(sql`ANALYZE`);
  const cookie = await signIn("perf-admin@example.org");
  // A saved receipt of the measured person's, for the check page. None in a tree without the module.
  const receiptId = await ownerDb()
    .execute(sql`SELECT id FROM receipt WHERE owner_id = ${admin.id} AND NOT draft ORDER BY date DESC, id LIMIT 1`)
    .then((r) => r.rows[0]?.id as string | undefined)
    .catch(() => undefined);
  await writeFile(process.env.PERF_OUT!, JSON.stringify({ cookie, userId: admin.id, roleId: roles[0].id, applicationId: roles[0].applications[0], receiptId }));
});
