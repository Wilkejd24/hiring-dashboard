// Shared setup for the check-in tests.

// Story 20.4: check-ins at 30, 60 and 90 days, and "A quick word". Every person is made up.

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect } from "vitest";
import { type UserActor } from "@/data/access";
import { getApplicantPage, openApplicantLink } from "@/data/access/applicant";
import { recordHire } from "@/data/access/moves";
import { startOnboarding } from "@/data/access/onboarding";
import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { getToday } from "@/data/access/today";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { onboarding, onboardingAnswer } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, clearEmails, openRole, readEmails, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

export const context = { ip: null };

export let after: AfterResponseTask[] = [];

export async function setup() {
  const admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const sami = actorFor(await addUser({ email: "staff@example.org", name: "Sami Staff", appRole: "staff" }));
  const roleId = (await openRole(admin, "Office Manager")).id;
  return { admin, hm, ivy, sami, roleId };
}

/** Hired, started on the starter checklist and welcomed: their token. */
export async function hire(admin: UserActor, roleId: string, name: string) {
  const email = `${name.split(" ")[0].toLowerCase()}@example.org`;
  const id = await addCandidateOk(admin, roleId, { name, email });
  expect(await recordHire(admin, id, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
  expect(await startOnboarding(admin, id, { templateId: STARTER_TEMPLATE_ID })).toMatchObject({ ok: true });
  expect(await sendWelcome(admin, id)).toMatchObject({ ok: true });
  for (const t of after.splice(0)) await t();
  const token = (await readEmails()).at(-1)!.text.match(LINK)![1];
  expect(await openApplicantLink(token, context)).toBe(true);
  return { id, token, email };
}

export const answers = () => getDb().select().from(onboardingAnswer);

export const moveStart = (id: string, startDate: string) => getDb().update(onboarding).set({ startDate }).where(eq(onboarding.applicationId, id));

/** Noon in church time on a day. */
export const noon = (day: string) => new Date(`${day}T18:00:00Z`);

export async function cardOf(token: string, now?: Date) {
  const page = await getApplicantPage(token, { ...context, now });
  if (page.state !== "ok") throw new Error(page.state);
  return page.view.welcome!.quickWord;
}

export async function quickLines(actor: UserActor, now?: Date) {
  return (await getToday(actor, now)).waiting.flatMap((r) => r.lines.filter((l) => l.kind === "quick_word"));
}

export function setUpFile() {
  beforeEach(async () => {
    after = [];
    setAfterResponseForTests((t) => after.push(t));
    await resetDatabase();
    await clearEmails();
  });

  afterEach(() => setAfterResponseForTests(null));
}
