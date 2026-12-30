// Shared setup for the limited role tests.

import { v7 as uuidv7 } from "uuid";
import { beforeEach, expect } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { saveRoleTeam } from "@/data/access/role-team";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Epic 16 story 2: a limited role is closed, on the server, to everyone but its lead, team, admins and (for one candidate) invited interviewers. */

export const NAME = "Quentin Hidden";

export const HEADER = "name,email address,phone,source,stage,outcome,decision date,screening sort";

export let admin: UserActor, lead: UserActor, member: UserActor, outsider: UserActor, interviewer: UserActor;

export let roleId: string, openRoleId: string, applicationId: string;

export async function invite(userId: string, status: "scheduled" | "cancelled" = "scheduled") {
  const id = uuidv7();
  const startsAt = new Date(Date.now() + 86_400_000);
  await getDb().insert(interview).values({
    id,
    applicationId,
    title: "Interview",
    status,
    startsAt,
    lengthMinutes: 30,
    placeKind: "phone",
    place: "Office phone",
    via: "ics",
    scheduledBy: lead.userId,
    ...(status === "cancelled" ? { cancelledAt: new Date() } : {}),
  });
  await getDb().insert(interviewInterviewer).values({ interviewId: id, userId });
  return id;
}

/** Every refusal is the same, names nobody and is in the access log. */
export async function refused(run: () => Promise<unknown>) {
  const before = (await auditEvents()).filter((e) => e.outcome === "refused").length;
  let message: string;
  try {
    const result = (await run()) as { ok: boolean; error?: { code: string; message: string } };
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    message = result.error!.message;
  } catch (error) {
    expect(error).toBeInstanceOf(AccessRefusedError);
    message = (error as Error).message;
  }
  expect(message).not.toContain(NAME);
  expect(message).not.toContain("Quiet");
  const events = (await auditEvents()).filter((e) => e.outcome === "refused");
  expect(events.length).toBeGreaterThan(before);
  expect(JSON.stringify(events.at(-1)!.details)).toContain("limited_role");
  expect(JSON.stringify(events)).not.toContain(NAME);
}

/** Record types that hold no role's data. A new type must go here or into role-limit's targets. */
export const OPEN_TYPES = [
  // "comparison" is refusal-only; getComparison applies the limit to each candidate itself.
  // "onboarding" is the New hires list, with no one record; listNewHires applies the limit to each hire itself.
  "access_log", "applicant_link", "automatic_email", "calendar_connection", "communication_attachment", "communication_item", "communication_plan", "communication_request", "communication_setup", "company_file", "comparison", "inbound_email", "intake_attempt", "interview_template", "message_release", "planning_center_event",
  "message_template", "offboarding", "offboarding_step", "onboarding", "onboarding_good_to_know", "onboarding_reminders", "onboarding_template", "portal_link", "portal_notice", "purge_run", "receipt", "receipt_file", "receipt_hand_in", "receipt_move", "receipt_move_file", "receipt_person", "receipt_place", "receipt_setup", "receipt_spending", "receipt_trip", "records", "report", "scheduling_settings", "settings",
  "staff_calendar_connection", "staff_job", "system", "time_off", "time_off_setup", "user", "website_kit",
];

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
    lead = actorFor(await addUser({ email: "l@example.org", name: "Lee Lead" }));
    member = actorFor(await addUser({ email: "m@example.org", name: "Mel Member", appRole: "interviewer" }));
    outsider = actorFor(await addUser({ email: "o@example.org", name: "Ola Outsider" }));
    interviewer = actorFor(await addUser({ email: "i@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
    roleId = (await openRole(admin, "Quiet Role")).id;
    openRoleId = (await openRole(admin, "Open Role")).id;
    applicationId = await addCandidateOk(admin, roleId, { name: NAME, email: "quentin@example.com" });
    expect(await saveRoleTeam(admin, roleId, { leadId: lead.userId, memberIds: [member.userId], limited: true })).toMatchObject({ ok: true });
  });
}
