import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { recordHire } from "@/data/access/moves";
import { addDays } from "@/data/hiring/start-date";
import { actorFor, addCandidateOk, addUser, openRole, ownerDb } from "./helpers";

/** A start date inside the accepted range (E08-REQ-02): two weeks from today in church time. */
export const HIRE_START = addDays(churchDate(new Date()), 14);

/** Someone hired for a role, and the manager who hired them. */
export async function hiredSomeone(flags: { worksWithMinors?: boolean } = {}) {
  const manager = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(manager, "Youth Pastor", flags);
  const applicationId = await addCandidateOk(manager, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const result = await recordHire(manager, applicationId, { reason: "Vote", startDate: HIRE_START });
  if (!result.ok) throw new Error(result.error.message);
  return { manager, applicationId };
}

/** The church's own list as migrations 0097 and 0098 seed it; the reset puts only the first template back. */
export async function seedStartingList() {
  for (const file of ["0097_starting_list", "0098_what_we_gave"]) {
    for (const statement of readFileSync(`db/migrations/${file}.sql`, "utf8").split("--> statement-breakpoint")) {
      if (/^(--[^\n]*\n)*\s*(INSERT|UPDATE)/.test(statement.trim())) await ownerDb().execute(sql.raw(statement));
    }
  }
}
