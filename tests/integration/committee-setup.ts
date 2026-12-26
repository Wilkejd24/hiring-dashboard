// Shared setup for the committee tests.

import { sql } from "drizzle-orm";
import { applicationHistory, applicationVote, committeeFeedback } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole } from "./helpers";

/** Story 3.4 (E03-REQ-37..53, INV-9): committee feedback and both votes, every row of the plan's matrix. */

// Dec 18, 2026, 11:00 in Chicago.
export const NOW = new Date("2026-12-18T17:00:00Z");

export const TODAY = "2026-12-18";

export const TOMORROW = "2026-12-19";

export const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

export const FEEDBACK = { receivedOn: TODAY, source: "Personnel committee chair", body: "The committee liked Sam's plan for volunteers.\nThey want references." };

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, admin, role, sam };
}

export const vote = (body: string, outcome: string, more: Record<string, unknown> = {}) => ({ body, outcome, decidedOn: TODAY, note: "", correctionReason: "", ...more });

export const feedbackRows = () => getDb().select().from(committeeFeedback);

export const voteRows = () => getDb().select().from(applicationVote);

export const historyOf = (applicationId: string, kind: string) =>
  getDb()
    .select()
    .from(applicationHistory)
    .where(sql`${applicationHistory.applicationId} = ${applicationId} and ${applicationHistory.kind} = ${kind}`);

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);
