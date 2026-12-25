// Story 19.12: the guard. Home, Today and the menu's numbers may not quietly ask the database more. Every person is made up.
import { Client } from "pg";
import { renderToReadableStream } from "react-dom/server.edge";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/src/access";
import { saveProgress } from "@/src/access/getting-started";
import { recordHire } from "@/src/access/moves";
import { addOnboardingTask, startOnboarding } from "@/src/access/onboarding";
import { STARTER_TEMPLATE_ID } from "@/src/hiring/onboarding-template-model";
import Home from "@/app/(staff)/(home)/page";
import TodayPage from "@/app/(staff)/today/page";
import { GET as menuCounts } from "@/app/api/menu-counts/route";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase, signIn } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/**
 * The most statements one view may send, `begin`, `commit`, permission reads and audit lines included, for the data
 * below. Raise a number only on purpose, and say in the pull request why the page has to ask more. Lower it when a
 * change asks less. Counted outside a Next.js request, where nothing is remembered between two askers, so the numbers
 * are higher than the live log's.
 */
const LIMITS: Record<string, Record<string, number>> = {
  "admin@example.org": { home: 59, today: 44, menu: 41 },
  // Plain staff: no Today, and their menu has nothing to count here.
  "sam@example.org": { home: 15, menu: 2 },
};

/**
 * One day for every run: these pages read by date (due, late, starting soon), and the made-up hire's dates are only
 * accepted near it, so the counts must not depend on the day the tests happen to run.
 */
const TODAY = new Date("2027-01-05T18:00:00Z");

let admin: UserActor;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: TODAY, shouldAdvanceTime: true });
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  for (const who of [admin, sam]) await saveProgress(who, "card");
  // A few of each, so a read made once per row shows up as more statements.
  for (const [r, title] of ["Worship Director", "Office Manager"].entries()) {
    const role = (await openRole(admin, title)).id;
    for (let i = 0; i < 3; i++) await addCandidateOk(admin, role, { name: `Applicant ${r}${i}`, email: `applicant${r}${i}@example.com` });
    const hired = await addCandidateOk(admin, role, { name: `New Hire ${r}`, email: `hire${r}@example.com` });
    unwrap(await recordHire(admin, hired, { reason: "Vote", startDate: HIRE_START }));
    unwrap(await startOnboarding(admin, hired, { templateId: STARTER_TEMPLATE_ID }));
    for (const who of [admin, sam]) unwrap(await addOnboardingTask(admin, hired, { title: "Order a key", dueDate: "2026-01-05", assigneeKind: "user", assigneeUserId: who.userId }));
  }
});

afterAll(() => void vi.useRealTimers());

async function statementsFor(view: () => Promise<unknown>): Promise<number> {
  const query = vi.spyOn(Client.prototype, "query");
  try {
    await view();
    return query.mock.calls.length;
  } finally {
    query.mockRestore();
  }
}

/** Rendered to the end, the parts that wait included. A page this person can't open fails here. */
const page = (of: () => Promise<React.ReactNode>) => async () => {
  const stream = await renderToReadableStream(await of());
  await stream.allReady;
  await new Response(stream).text();
};

describe("database statements per view", () => {
  for (const [email, limits] of Object.entries(LIMITS)) {
    it(`stays within the limit for ${email}`, async () => {
      request.cookie = await signIn(email);
      const took: Record<string, number> = {};
      took.home = await statementsFor(page(Home));
      if (limits.today !== undefined) took.today = await statementsFor(page(TodayPage));
      took.menu = await statementsFor(() => menuCounts());
      for (const [view, limit] of Object.entries(limits)) {
        expect(took[view], `${view}: ${took[view]} statements, the limit is ${limit}`).toBeLessThanOrEqual(limit);
        // Far under means the count is not counting, or the limit is stale: lower it.
        expect(took[view], `${view}: ${took[view]} statements, far under the limit of ${limit}: lower it`).toBeGreaterThan(limit * 0.8);
      }
    });
  }
});
