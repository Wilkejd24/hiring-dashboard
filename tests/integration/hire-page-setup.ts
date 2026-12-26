// Shared setup for the new hire's page tests.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect } from "vitest";
import { Welcome } from "@/app/(apply)/my/welcome";
import { GET as firstDayRoute } from "@/app/(apply)/my/first-day/ics/route";
import { APPLICANT_COOKIE, getApplicantPage, openApplicantLink } from "@/data/access/applicant";
import { recordHire } from "@/data/access/moves";
import { getWelcomeTasks } from "@/data/access/new-hire-tasks";
import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { actorFor, addCandidateOk, addUser, clearEmails, openRole, readEmails, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 20.1: the new hire's page. Synthetic people only. */

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

export const context = { ip: null };

export let tasks: AfterResponseTask[] = [];

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  const morgan = await addUser({ email: "morgan@example.org", name: "Morgan Reed", appRole: "staff" });
  const taylor = await addUser({ email: "taylor@example.org", name: "Taylor Moss", appRole: "staff" });
  const sam = await addUser({ email: "lee@example.org", name: "Pastor Lee", appRole: "staff" });
  const role = await openRole(hm, "Office Manager");
  const id = await addCandidateOk(hm, role.id, { name: "Jordan Ellis", email: "jordan@example.org" });
  const hired = await recordHire(hm, id, { reason: "Vote", startDate: HIRE_START });
  if (!hired.ok) throw new Error(hired.error.message);
  return { hm, ivy, morgan, taylor, lee: sam, role, id };
}

export const blank = { arrivalTime: "", place: "", contactUserId: "", bring: "", schedule: [], note: "", noteFromUserId: "", buddyUserId: "", supervisorUserId: "" };

export async function welcome(hm: ReturnType<typeof actorFor>, id: string) {
  const sent = await sendWelcome(hm, id);
  if (!sent.ok) throw new Error(sent.error.message);
  for (const t of tasks.splice(0)) await t();
  const token = (await readEmails()).at(-1)!.text.match(LINK)![1];
  expect(await openApplicantLink(token, context)).toBe(true);
  return token;
}

export async function hirePage(token: string) {
  const page = await getApplicantPage(token, context);
  if (page.state !== "ok") throw new Error(page.state);
  return page.view.welcome;
}

export async function render(token: string, now?: Date) {
  const view = (await hirePage(token))!;
  const own = await getWelcomeTasks(token, context);
  return renderToStaticMarkup(createElement(Welcome, { welcome: view, tasks: own.state === "ok" ? own.tasks : [], now }));
}

export const calendar = (token: string) => firstDayRoute(new Request("https://x.test/my/first-day/ics", { headers: { cookie: `${APPLICANT_COOKIE}=${token}` } }));

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });

  afterEach(() => setAfterResponseForTests(null));
}
