// Story 19.1: the Staff role signs in and sees nothing of hiring. This file
// reads app/ and src/ from disk, so a new page, route or server action fails
// here until someone decides whether Staff may reach it.
import { DEFAULT_DEADLINES } from "@/src/communications/deadlines";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isValidElement, type ReactNode } from "react";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AccessRefusedError } from "@/src/access";
import { Refused } from "@/app/(staff)/refused";
import { ROLE_PERMISSIONS } from "@/src/identity/permissions";
import { accessFor, actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const request = vi.hoisted(() => ({ cookie: "", kept: [] as unknown[][] }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: (...cookie: unknown[]) => void request.kept.push(cookie) }),
}));
// The church fonts are build-time only; the preview page imports them.
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "", style: {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const root = path.resolve(__dirname, "../..");
const files = (dir: string) =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f.split(path.sep).join("/")}`);

/** Real records, and ids that name nothing: the answer to Staff must not differ. */
type Ids = { roleId: string; applicationId: string; personId: string; id: string; token: string; linkId: string };
const missing: Ids = {
  roleId: "0193e0a0-0000-7000-8000-0000000000a1",
  applicationId: "0193e0a0-0000-7000-8000-0000000000a2",
  personId: "0193e0a0-0000-7000-8000-0000000000a3",
  id: "0193e0a0-0000-7000-8000-0000000000a4",
  token: "not-a-token",
  linkId: "0193e0a0-0000-7000-8000-0000000000a5",
};
let real: Ids;
let staffId: string;
let documentId: string;
/** Text that only hiring data holds. */
const SECRETS = ["Zebedee Quillfeather", "zebedee.q@example.org", "Night Shift Sexton"];

beforeAll(async () => {
  await resetDatabase();
  const admin = actorFor(await addUser({ email: "admin@example.org", appRole: "admin", name: "Ada Admin" }));
  const staff = await addUser({ email: "sam@example.org", appRole: "staff", name: "Sam Staff" });
  staffId = staff.id;
  const role = await openRole(admin, SECRETS[2]);
  const applicationId = await addCandidateOk(admin, role.id, { name: SECRETS[0], email: SECRETS[1] });
  const { uploadDocument } = await import("@/src/access/documents");
  const uploaded = await uploadDocument(admin, applicationId, { name: "resume.txt", bytes: new TextEncoder().encode("Sexton since 1999.") });
  if (!uploaded.ok) throw new Error(uploaded.error.message);
  documentId = uploaded.data.documentId;
  const person = await ownerDb().execute(sql`SELECT person_id FROM application WHERE id = ${applicationId}`);
  real = { ...missing, roleId: role.id, applicationId, personId: String(person.rows[0].person_id), id: admin.userId };
  request.cookie = await signIn("sam@example.org");
});

/** Every row of every table but the sign-in ones and the audit log. */
async function snapshot() {
  const tables = await ownerDb().execute(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('audit_event', 'session', 'verification') ORDER BY tablename`,
  );
  const out: Record<string, string> = {};
  for (const { tablename } of tables.rows as { tablename: string }[]) {
    const rows = await ownerDb().execute(sql.raw(`SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS h FROM "${tablename}" t`));
    out[tablename] = String(rows.rows[0].h);
  }
  return out;
}

const staffEvents = async () => (await auditEvents()).filter((e) => e.actorUserId === staffId);

// Pages -------------------------------------------------------------------

/**
 * `refused`: renders <Refused/>. `redirect`: an old address that only sends on to a
 * refused page. `home`: the portal home, which for Staff is the greeting with nothing of hiring. `own`: open to
 * Staff, but holds only what was given to them: with nothing given, nothing of hiring and nothing recorded
 * (what it shows with a task is staff-tasks.test.ts). `closed`: a page that does not exist while its module is
 * closed, as the receipt module starts (receipts.test.ts opens it). `public`: has no staff session at all.
 */
type PageDecision = "refused" | "home" | "own" | "closed" | "public" | { redirect: string };
const PAGES: Record<string, PageDecision> = {
  "app/(staff)/(home)/page.tsx": "home",
  "app/(staff)/today/page.tsx": "refused",
  "app/(staff)/access-log/page.tsx": { redirect: "/settings/access-log" },
  "app/(staff)/alerts/page.tsx": "refused",
  "app/(staff)/keep-in-mind/page.tsx": "refused",
  // Story 20.3: the reader's own onboarding tasks. No permission; bound to "assigned to me".
  "app/(staff)/my-tasks/page.tsx": "own",
  // Epic 24: one's own time off; not there until an admin has set it up (time-off.test.ts).
  "app/(staff)/time-off/page.tsx": "closed",
  // Story 19.10: how far the reader is with the walkthrough, and nothing else.
  "app/(staff)/getting-started/page.tsx": "own",
  "app/(staff)/getting-started/phone/page.tsx": "own",
  "app/(staff)/my-calendar/page.tsx": "refused",
  // Story 20.2: the Onboarding module. `candidate.view`, so nothing of it for Staff (their own tasks are story 20.3).
  "app/(staff)/onboarding/(list)/page.tsx": "refused",
  "app/(staff)/onboarding/[applicationId]/page.tsx": "refused",
  "app/(staff)/records/page.tsx": { redirect: "/settings/records" },
  // Story 22.1: communications. Refused while the module is closed, as it starts; communications.test.ts opens it.
  "app/(staff)/communications/page.tsx": "refused",
  "app/(staff)/communications/calendar/page.tsx": "refused",
  "app/(staff)/communications/[id]/page.tsx": "refused",
  "app/(staff)/communications/[id]/edit/page.tsx": "refused",
  // Story 22.2: design work and To do, for those who change the plan.
  "app/(staff)/communications/requests/[id]/brief/page.tsx": "refused",
  "app/(staff)/communications/to-do/page.tsx": { redirect: "/communications/requests" },
  "app/(staff)/communications/requests/page.tsx": "refused",
  "app/(staff)/communications/requests/new/page.tsx": "refused",
  "app/(staff)/communications/requests/[id]/edit/page.tsx": "refused",
  "app/(staff)/communications/requests/[id]/page.tsx": "refused",
  "app/(staff)/receipts/(mine)/page.tsx": "closed",
  "app/(staff)/receipts/(mine)/check/[id]/page.tsx": "closed",
  "app/(staff)/receipts/mileage/page.tsx": "closed",
  "app/(staff)/receipts/mileage/new/page.tsx": "closed",
  "app/(staff)/receipts/mileage/[id]/page.tsx": "closed",
  "app/(staff)/receipts/mileage/places/page.tsx": "closed",
  "app/(staff)/receipts/practice/[step]/page.tsx": "closed",
  "app/(staff)/receipts/spending/page.tsx": "closed",
  // Story 21.4: handing in, and finance's pages, which do not exist without finance access either.
  "app/(staff)/receipts/hand-in/page.tsx": "closed",
  // Story 21.11: where one's own reports are emailed.
  "app/(staff)/receipts/send-to/page.tsx": "closed",
  "app/(staff)/receipts/finance/page.tsx": "closed",
  "app/(staff)/receipts/finance/[id]/page.tsx": "closed",
  "app/(staff)/receipts/finance/left/[id]/page.tsx": "closed",
  "app/(staff)/reports/page.tsx": "refused",
  "app/(staff)/roles/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/boards/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/committee/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/compare/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/decisions/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/import/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/review/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/setup/page.tsx": "refused",
  "app/(staff)/search/page.tsx": "refused",
  "app/(staff)/settings/(index)/page.tsx": "refused",
  "app/(staff)/settings/access-log/page.tsx": "refused",
  "app/(staff)/settings/calendar/page.tsx": "refused",
  "app/(staff)/settings/communications/page.tsx": "refused",
  "app/(staff)/settings/communications/deadlines/page.tsx": "refused",
  "app/(staff)/settings/communications/design-site/page.tsx": "refused",
  "app/(staff)/settings/communications/places/page.tsx": "refused",
  "app/(staff)/settings/communications/planning-center/page.tsx": "refused",
  "app/(staff)/settings/home/page.tsx": "refused",
  "app/(staff)/settings/interviews/page.tsx": "refused",
  "app/(staff)/settings/onboarding/(list)/page.tsx": "refused",
  "app/(staff)/settings/onboarding/[id]/page.tsx": "refused",
  "app/(staff)/settings/onboarding/good-to-know/page.tsx": "refused",
  "app/(staff)/settings/receipts/page.tsx": "refused",
  "app/(staff)/settings/receipts/accounts/page.tsx": "refused",
  "app/(staff)/settings/receipts/church/page.tsx": "refused",
  "app/(staff)/settings/receipts/mileage/page.tsx": "refused",
  "app/(staff)/settings/receipts/move/page.tsx": "refused",
  "app/(staff)/settings/receipts/reports/page.tsx": "refused",
  "app/(staff)/settings/records/page.tsx": "refused",
  "app/(staff)/settings/templates/page.tsx": "refused",
  "app/(staff)/settings/time-off/page.tsx": "refused",
  "app/(staff)/settings/users/(list)/page.tsx": "refused",
  "app/(staff)/settings/users/add/page.tsx": "refused",
  "app/(staff)/settings/users/[id]/page.tsx": "refused",
  "app/(staff)/settings/website/page.tsx": "refused",
  "app/(staff)/templates/page.tsx": { redirect: "/settings/templates" },
  "app/(staff)/users/page.tsx": { redirect: "/settings/users" },
  "app/(staff)/users/[id]/page.tsx": { redirect: "/settings/users/" },
  "app/(preview)/roles/[roleId]/preview/page.tsx": "refused",
  // Story 20.1, "See their page": `onboarding.manage` only.
  "app/(preview)/applications/[applicationId]/their-page/page.tsx": "refused",
  "app/(apply)/jobs/page.tsx": "public",
  "app/(apply)/jobs/[roleId]/page.tsx": "public",
  "app/(apply)/jobs/[roleId]/apply/page.tsx": "public",
  "app/(apply)/my/page.tsx": "public",
  "app/(apply)/my/expired/page.tsx": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/page.tsx": "public",
  "app/(embed)/embed/jobs/page.tsx": "public",
  "app/(review)/review/[linkId]/page.tsx": "public",
  "app/(review)/review/[linkId]/[applicationId]/page.tsx": "public",
  "app/r/page.tsx": "public",
  "app/sign-in/page.tsx": "public",
};

/** Walks a rendered (not yet mounted) element tree. */
function contains(node: ReactNode, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((child) => contains(child, type));
  if (!isValidElement<{ children?: ReactNode }>(node)) return false;
  return node.type === type || contains(node.props.children, type);
}

async function renderPage(file: string, ids: Ids) {
  const page = (await import(path.join(root, file))) as { default: (props: unknown) => Promise<ReactNode> };
  try {
    const tree = await page.default({ params: Promise.resolve(ids), searchParams: Promise.resolve({ q: "Zebedee" }) });
    return { tree, redirect: null as string | null };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
    return { tree: null, redirect: digest.split(";")[2] };
  }
}

describe("staff role", () => {
  it("holds nothing by itself: every module is off until it is turned on (story 19.22)", () => {
    expect(ROLE_PERMISSIONS.staff).toEqual([]);
  });
});

describe("pages, as Staff", () => {
  it("every page has a decision", () => {
    const found = files("app").filter((f) => /\/page\.tsx?$/.test(f));
    expect(found.sort()).toEqual(Object.keys(PAGES).sort());
  });

  for (const [file, decision] of Object.entries(PAGES)) {
    if (decision === "public") continue;
    it(file, async () => {
      for (const ids of [real, missing]) {
        if (decision === "closed") {
          await expect(renderPage(file, ids)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
          continue;
        }
        const { tree, redirect } = await renderPage(file, ids);
        const shown = JSON.stringify(tree ?? "");
        for (const secret of SECRETS) expect(shown).not.toContain(secret);
        if (decision === "refused") {
          expect(redirect).toBeNull();
          expect(contains(tree, Refused)).toBe(true);
        } else if (decision === "home" || decision === "own") {
          expect(redirect).toBeNull();
          expect(shown).not.toMatch(/hiring|candidate|interview/i);
        } else {
          // Old addresses carry the query along.
          expect(redirect?.split("?")[0]).toBe(decision.redirect.endsWith("/") ? decision.redirect + ids.id : decision.redirect);
        }
      }
      // Only signing in was ever allowed.
      expect((await staffEvents()).filter((e) => e.outcome === "allowed" && !e.action.startsWith("sign_in"))).toEqual([]);
    });
  }

  it("every old address sends on to a page listed as refused", () => {
    for (const decision of Object.values(PAGES)) {
      if (typeof decision !== "object") continue;
      const target = decision.redirect.replace(/\/$/, "/[id]");
      const match = Object.entries(PAGES).find(([file]) => file.replace("app/(staff)", "").replace("/(list)", "").replace("/(index)", "").replace("/page.tsx", "") === target);
      expect(match?.[1], target).toBe("refused");
    }
  });
});

// Routes ------------------------------------------------------------------

/**
 * `status`: the one answer Staff gets, for a real id and a made-up one.
 * `open`: sign-in, sign-out and keep-alive. `public` and `worker`: never read a staff session.
 */
type RouteDecision =
  | { method: "GET" | "POST"; status: number; location?: string; body?: unknown; numbers?: true }
  | "open"
  | "public"
  | "worker";
const ROUTES: Record<string, RouteDecision> = {
  "app/(preview)/roles/[roleId]/preview/share-image/route.tsx": { method: "GET", status: 403 },
  "app/(staff)/interviews/confirm/[token]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/interviews/decline/[token]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/my-calendar/connect/route.ts": { method: "POST", status: 403 },
  "app/(staff)/records/export/candidates/[personId]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/records/export/system/route.ts": { method: "GET", status: 403 },
  // Story 21.2: the receipt module is closed here, so there is nothing (receipts-add.test.ts opens it).
  "app/(staff)/receipts/files/[fileId]/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/read/route.ts": { method: "POST", status: 404 },
  "app/(staff)/receipts/upload/route.ts": { method: "POST", status: 404 },
  // Story 21.4: the PDF and spreadsheet, and handed-in files for finance (receipts-hand-in.test.ts opens them).
  "app/(staff)/receipts/export/route.ts": { method: "GET", status: 404 },
  // Story 21.11: the mileage report (receipts-report.test.ts opens it).
  "app/(staff)/receipts/mileage/report/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/finance/export/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/finance/files/[fileId]/route.ts": { method: "GET", status: 404 },
  "app/(staff)/roles/[roleId]/boards/write/route.ts": { method: "POST", status: 200, body: { mode: "auto" } },
  "app/(staff)/settings/calendar/callback/route.ts": { method: "GET", status: 303, location: "/settings/calendar" },
  "app/(staff)/settings/calendar/connect/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/onboarding/files/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/onboarding/files/[id]/route.ts": { method: "GET", status: 403 },
  // Story 21.6: moving from the old receipt app, for admins and finance (receipts-move.test.ts).
  "app/(staff)/settings/receipts/move/file/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/receipts/move/step/route.ts": { method: "POST", status: 403 },
  "app/applications/[applicationId]/documents/route.ts": { method: "POST", status: 403 },
  "app/imports/[roleId]/route.ts": { method: "POST", status: 403 },
  // A signed five-minute link, checked against the person it was made for: tested below.
  "app/files/[token]/route.ts": { method: "GET", status: 403 },
  "app/api/auth/[...all]/route.ts": "open",
  "app/(apply)/jobs/[roleId]/apply/send/route.ts": "public",
  "app/(apply)/jobs/[roleId]/opengraph-image/route.tsx": "public",
  "app/(apply)/jobs/feed.xml/route.ts": "public",
  "app/(apply)/jobs/opengraph-image/route.tsx": "public",
  // Story 20.1: the new hire's own calendar file, by their private link's cookie.
  "app/(apply)/my/first-day/ics/route.ts": "public",
  "app/(apply)/my/forget/route.ts": "public",
  "app/(apply)/my/interview/[interviewId]/ics/route.ts": "public",
  "app/(apply)/my/interview/[interviewId]/pick/route.ts": "public",
  "app/(apply)/my/link-again/route.ts": "public",
  "app/(apply)/my/open/[token]/route.ts": "public",
  "app/(apply)/my/steps/[stepId]/route.ts": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/file/route.ts": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/submit/route.ts": "public",
  "app/(apply)/my/quick-word/route.ts": "public",
  "app/(review)/review/[linkId]/session/route.ts": "public",
  // Story 21.3: place search, closed with the receipt module (receipts-mileage.test.ts opens it).
  "app/(staff)/receipts/mileage/lookup/route.ts": { method: "POST", status: 404, body: { kind: "search", q: "Zebedee" } },
  "app/r/open/route.ts": "public",
  "app/internal/email-events/route.ts": "worker",
  // Story 19.8: everyone signed in gets their own menu numbers, and nothing but numbers (menu-counts.test.ts).
  "app/api/menu-counts/route.ts": { method: "GET", status: 200, numbers: true },
  "app/internal/interview-sync/route.ts": "worker",
  "app/internal/message-release/route.ts": "worker",
  "app/internal/onboarding-reminders/route.ts": "worker",
  "app/internal/posts-write/route.ts": "worker",
  "app/internal/purge/route.ts": "worker",
  "app/internal/text-sweep/route.ts": "worker",
};

async function callRoute(file: string, decision: Exclude<RouteDecision, string>, ids: Ids) {
  const route = (await import(path.join(root, file))) as Record<string, (r: Request, c: unknown) => Promise<Response>>;
  const headers: Record<string, string> = {
    cookie: request.cookie,
    origin: TEST_BASE_URL,
    "sec-fetch-site": "same-origin",
  };
  if (decision.body) headers["content-type"] = "application/json";
  const req = new Request(`${TEST_BASE_URL}/x`, {
    method: decision.method,
    headers,
    body: decision.body ? JSON.stringify(decision.body) : undefined,
  });
  const response = await route[decision.method](req, { params: Promise.resolve(ids) });
  return { status: response.status, location: response.headers.get("location"), text: await response.text() };
}

describe("routes, as Staff", () => {
  it("every route has a decision", () => {
    const found = files("app").filter((f) => /\/route\.tsx?$/.test(f));
    expect(found.sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("a page or route listed as public or worker-only reads no staff session", () => {
    for (const [file, decision] of [...Object.entries(PAGES), ...Object.entries(ROUTES)]) {
      // Sign-in reads the session only to send someone already signed in on their way.
      if ((decision !== "public" && decision !== "worker") || file === "app/sign-in/page.tsx") continue;
      expect(readFileSync(path.join(root, file), "utf8"), file).not.toMatch(/StaffSession|staffSessionFrom/);
    }
  });

  for (const [file, decision] of Object.entries(ROUTES)) {
    if (typeof decision === "string") continue;
    it(file, async () => {
      const before = await snapshot();
      const answers = [await callRoute(file, decision, real), await callRoute(file, decision, missing)];
      for (const answer of answers) {
        expect(answer.status).toBe(decision.status);
        if (decision.location) expect(answer.location).toContain(decision.location);
        for (const secret of SECRETS) expect(answer.text).not.toContain(secret);
      }
      // The same words either way: a refusal must not say whether the record exists.
      expect(answers[0].text).toBe(answers[1].text);
      // The boards writer answers in its own shape, with a 200.
      if (decision.numbers) expect(Object.values(JSON.parse(answers[0].text)).every((n) => typeof n === "number")).toBe(true);
      else if (decision.status === 200) expect(JSON.parse(answers[0].text)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await snapshot()).toEqual(before);
    });
  }
});

// Server actions ----------------------------------------------------------

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

/** For each "use server" file: the arguments to call each export with as Staff, or why it is not a staff action. */
type Call = () => unknown[];
const A = () => real.applicationId;
const R = () => real.roleId;
const X = () => missing.id;
const AT = () => new Date().toISOString();
const APP = "app/(staff)";
const TASK = { title: "t", details: "", assigneeKind: "hire", assigneeUserId: "", hireTaskKind: "", dueDate: "2027-01-05" };
const PROFILE = `${APP}/roles/[roleId]/applications/[applicationId]`;
const ACTIONS: Record<string, Record<string, Call> | "public" | "open"> = {
  "app/(review)/review/[linkId]/actions.ts": "public",
  "src/identity/actions.ts": "open",
  // Story 19.11: light or dark, for anyone signed in, in a cookie on their own browser. Checked below.
  [`${APP}/appearance-action.ts`]: "open",
  [`${APP}/alerts/actions.ts`]: { saveAlertsAction: () => [null, form({ enabled: "on", mentions: "on" })] },
  [`${APP}/keep-in-mind/actions.ts`]: {
    otherRoleOptionsAction: () => [A()],
    addToOtherRoleAction: () => [A(), { roleId: R(), reason: "x", files: true, answers: true, notes: true, endOriginal: false }],
    keepInMindAction: () => [A(), "note"],
    removeFromKeepInMindAction: () => [real.personId],
  },
  [`${APP}/my-calendar/actions.ts`]: { disconnectOwnCalendarAction: () => [] },
  // Story 20.3: Staff may call this, for their own tasks only. A task not given to them is refused and recorded.
  [`${APP}/my-tasks/actions.ts`]: { completeMyTaskAction: () => [X()] },
  [`${APP}/onboarding/[applicationId]/actions.ts`]: { markAnswerReadAction: () => [{ applicationId: A(), question: "before", answeredAt: AT() }] },
  [`${APP}/needs-you/alert-actions.ts`]: { dismissInterviewAlertAction: () => [X()] },
  [`${APP}/records/actions.ts`]: {
    placeLegalHoldAction: () => [{ scope: "person", targetId: real.personId, reason: "x" }],
    releaseLegalHoldAction: () => [X()],
  },
  [`${PROFILE}/document-actions.ts`]: {
    documentLinkAction: () => [documentId, "inline"],
    removeDocumentAction: () => [documentId],
    eraseDocumentAction: () => [documentId],
  },
  [`${PROFILE}/interview-actions.ts`]: {
    loadScheduleDataAction: () => [A()],
    bookInterviewAction: () => [A(), {}],
    changeInterviewAction: () => [X(), {}],
    cancelInterviewAction: () => [X(), ""],
  },
  [`${PROFILE}/offer-actions.ts`]: {
    offerInterviewAction: () => [A(), {}],
    cancelOfferAction: () => [X(), ""],
    copySchedulingLinkAction: () => [X()],
    answerRequestAction: () => [X(), "confirmed"],
    replaceInterviewerAction: () => [X(), X(), X()],
    confirmRequestAction: () => [X()],
  },
  [`${PROFILE}/scorecard-actions.ts`]: { saveScorecardAction: () => [X(), {}] },
  [`${APP}/roles/[roleId]/boards/actions.ts`]: {
    markPostedAction: () => [R(), { boardKey: "indeed", postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    markOtherPostedAction: () => [R(), { boardName: "Board", boardUrl: "https://example.org", postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    editPostAction: () => [X(), { postedOn: "2026-01-05", endsOn: "2026-02-05" }],
    takeDownPostAction: () => [X()],
    undoPostAction: () => [X(), "posted"],
    savePostTextAction: () => [R(), "description", "text"],
  },
  [`${APP}/roles/[roleId]/bulk-actions.ts`]: {
    bulkMoveAction: () => [A(), { stageId: "interview", reason: "x" }],
    bulkDeclineAction: () => [A(), "x"],
    bulkSendAction: () => [A(), { messageId: X(), templateId: X() }],
    bulkDoneAction: () => [],
  },
  [`${APP}/roles/[roleId]/row-actions-server.ts`]: { openRowDialogAction: () => [R(), A(), "decline"] },
  [`${APP}/roles/[roleId]/setup/scorecard-actions.ts`]: { saveScorecardItemsAction: () => [R(), "Care\nCraft"] },
  [`${APP}/roles/[roleId]/setup/team-actions.ts`]: { saveRoleTeamAction: () => [null, form({ roleId: R(), leadId: staffId })] },
  [`${APP}/roles/actions.ts`]: {
    createRoleAction: () => [null, form({ title: "Made by staff" })],
    deleteDraftRoleAction: () => [R()],
    updateRoleAction: () => [null, form({ roleId: R(), title: "Renamed" })],
    updateRolePublicAction: () => [null, form({ roleId: R(), publicDescription: "x" })],
    changeRoleStatusAction: () => [null, form({ roleId: R(), to: "closed" })],
    saveStagesAction: () => [R(), {}],
    addCandidateAction: () => [null, form({ roleId: R(), name: "New Person", email: "new@example.org" })],
    updateApplicantAction: () => [null, form({ applicationId: A(), name: "Renamed" })],
    writeNoteAction: () => [A(), "a note"],
    replyToNoteAction: () => [X(), "a reply"],
    editNoteAction: () => [X(), "an edit"],
    markMentionsSeenAction: () => [A()],
    saveWriteupAction: () => [A(), { summary: "s", strengths: "", concerns: "", questions: "", baseVersion: 0 }],
    draftWriteupAction: () => [A()],
    recordFeedbackAction: () => [A(), { receivedOn: "2026-01-05", source: "Board", body: "x" }],
    editFeedbackAction: () => [X(), { receivedOn: "2026-01-05", source: "Board", body: "x" }],
    recordVoteAction: () => [A(), { body: "committee", outcome: "approved", decidedOn: "2026-01-05", note: "", correctionReason: "" }],
    setArchivedAction: () => [A(), true],
    deleteCandidateAction: () => [A(), "Zebedee Quillfeather"],
    setRatingAction: () => [A(), "yes"],
    changeStageAction: () => [R(), { kind: "add", name: "Extra" }],
    moveAction: () => [A(), { kind: "decline", reason: "x" }],
    hirePrepAction: () => [A()],
    changeStartDateAction: () => [A(), { startDate: "2027-01-05", reason: "x" }],
    startOnboardingAction: () => [A(), { templateId: X() }],
    addOnboardingTaskAction: () => [A(), TASK],
    editOnboardingTaskAction: () => [X(), TASK],
    skipOnboardingTaskAction: () => [X(), { reason: "x" }],
    completeOnboardingTaskAction: () => [X(), {}],
    saveWelcomeDetailsAction: () => [A(), { arrivalTime: "09:00", place: "x", contactUserId: staffId, bring: "", schedule: [] }],
    sendWelcomeAction: () => [A()],
    cancelOnboardingAction: () => [A(), { reason: "x" }],
  },
  [`${APP}/roles/assessment-actions.ts`]: { recordAssessmentAction: () => [A(), "disc", {}] },
  [`${APP}/roles/message-actions.ts`]: {
    draftMessageAction: () => [A(), X()],
    sendMessageAction: () => [A(), { messageId: X(), templateId: null, kind: "other", subject: "s", body: "b" }],
    attachableFilesAction: () => [A()],
    rescheduleMessageAction: () => [X(), { date: "2027-01-05", time: "09:00" }],
    retryMessageAction: () => [X()],
    resendMessageAction: () => [X(), true],
    logContactAction: () => [A(), { contactedOn: "2026-01-05", way: "phone", note: "x", isDecision: false }],
    correctContactAction: () => [X(), { contactedOn: "2026-01-05", isDecision: false, reason: "x" }],
    sendDecisionBatchAction: () => [R(), { outcome: "declined", templateId: null, subject: "s", body: "b", recipients: [{ applicationId: A(), messageId: X() }] }],
    cancelMessageAction: () => [X()],
    sendNowAction: () => [X()],
    cancelBatchAction: () => [[X()], R()],
  },
  [`${APP}/roles/share-link-actions.ts`]: {
    createShareLinkAction: () => [R(), { label: "x", applicationIds: [A()] }],
    setShareLinkCandidatesAction: () => [X(), { add: [A()], remove: [] }],
    revokeShareLinkAction: () => [X()],
  },
  [`${APP}/roles/step-actions.ts`]: {
    saveStepsAction: () => [R(), {}],
    stepAction: () => ["send", A(), "step"],
    recordStepAction: () => [A(), "step", form({ kind: "intro_video", url: "https://example.org/v" })],
  },
  // Story 21.3: one's own trips and places, which Staff may use; closed with the module (receipts-mileage.test.ts).
  [`${APP}/receipts/mileage/actions.ts`]: "open",
  // Story 19.10: one's own progress through the walkthrough, which everyone may note and clear (getting-started.test.ts).
  [`${APP}/getting-started/actions.ts`]: "open",
  [`${APP}/settings/calendar/actions.ts`]: { saveSchedulingSettingsAction: () => [{}], disconnectCalendarAction: () => [] },
  // Story 22.1: changing the plan needs communications access, open or closed.
  [`${APP}/communications/actions.ts`]: {
    skipEventAction: () => ["1", true],
    updateItemAction: () => [X(), { title: "x", audience: "", level: 1, kind: "event", date: "2027-02-05", weeks: "", time: "", notes: "", ownerId: staffId }, { version: 1, moveDays: false }],
    deleteItemAction: () => [X(), 1],
    addPlaceAction: () => [X(), { placeId: X(), day: "2027-01-05" }],
    changePlaceAction: () => [X(), { state: "ready" }],
    removePlaceAction: () => [X()],
    moveDayAction: () => [X(), "2027-01-05", "2027-01-12"],
    takeOffAction: () => [X(), "2027-01-05"],
    markReadyAction: () => [[{ id: X(), version: 1 }]],
    addDesignToItemAction: () => [X()],
    addToPlanAction: () => [{ title: "x", places: [{ placeId: X(), days: ["2027-01-10"] }], notes: "", audience: "", eventId: "" }],
  },
  // Story 22.3: requests are everyone's once the module is open; here it is closed (communication-requests.test.ts).
  [`${APP}/communications/requests/actions.ts`]: {
    sendRequestAction: () => [{ what: "x", audience: "x", when: "unsure", date: "", note: "" }],
    changeRequestAction: () => [X(), "2027-01-05T00:00:00.000Z", { what: "x", audience: "x", when: "unsure", date: "", note: "" }],
    takeBackRequestAction: () => [X(), "2027-01-05T00:00:00.000Z"],
    declineRequestAction: () => [X(), "2027-01-05T00:00:00.000Z", "x"],
    markAnswersSeenAction: () => [[]],
    sayYesAction: () => [X(), "2027-01-05T00:00:00.000Z", { level: 1, placeIds: [], when: "event", date: "", weeks: "", jobs: [], line: "" }],
    askTheAskerAction: () => [X(), "2027-01-05T00:00:00.000Z", "x"],
    writeBackAction: () => [X(), "2027-01-05T00:00:00.000Z", "x"],
    settleChangeAction: () => [X(), "2027-01-05T00:00:00.000Z", ""],
    setJobDoneAction: () => [X(), { done: true, link: "" }],
    saveBriefAction: () => [X(), { version: "x", values: {} }],
    markSentAction: () => [X(), "x", true],
    askForFactsAction: () => [X(), "x", "https://example.org"],
    checkFactsAction: () => [X(), "x", { right: true, note: "" }],
    addJobAction: () => [X(), "design"],
    removeJobAction: () => [X()],
  },
  [`${APP}/settings/communications/actions.ts`]: {
    connectPlanningCenterAction: () => [{ id: "x", secret: "x" }],
    disconnectPlanningCenterAction: () => [],
    savePlaceAction: () => [X(), { name: "x", weekday: 0, spots: "1", inUse: true, weeks: ["1", "", "", "", ""] }],
    movePlaceAction: () => [X(), "up"],
    setDesignUrlAction: () => ["https://example.org"],
    saveDeadlinesAction: () => [DEFAULT_DEADLINES],
  },
  // Epic 24: everyone's, once an admin has set it up; here it is not (time-off.test.ts).
  [`${APP}/time-off/actions.ts`]: {
    openAskAction: () => [],
    askForTimeOffAction: () => [{ first: "2027-02-01", last: "2027-02-01", part: "all", note: "" }],
    changeAskedAction: () => [X(), AT(), { first: "2027-02-01", last: "2027-02-01", part: "all", note: "" }],
    takeBackAskedAction: () => [X(), AT()],
    answerTimeOffAction: () => [X(), AT(), { yes: true }],
    undoYesAction: () => [X(), AT()],
    markTimeOffSeenAction: () => [X(), AT()],
  },
  [`${APP}/settings/time-off/actions.ts`]: { saveTimeOffSetupAction: () => [{ approverId: staffId, backupId: real.id }] },
  [`${APP}/settings/home/actions.ts`]: {
    savePortalLinkAction: () => [null, { place: "tool", name: "Made by staff", line: "", url: "https://example.org", icon: "link" }],
    deletePortalLinkAction: () => [X()],
    movePortalLinkAction: () => [X(), "up"],
    savePortalNoticeAction: () => [{ title: "Made by staff", line: "", lastDay: "" }],
    removePortalNoticeAction: () => [],
  },
  [`${APP}/settings/interviews/actions.ts`]: { saveInterviewTemplateAction: () => [null, {}], deleteInterviewTemplateAction: () => [X()] },
  [`${APP}/settings/onboarding/actions.ts`]: {
    saveGoodToKnowAction: () => [[{ question: "q", answer: "a" }], null],
    createTemplateAction: () => ["Made by staff", null],
    renameTemplateAction: () => [X(), "x", AT()],
    retireTemplateAction: () => [X(), AT()],
    restoreTemplateAction: () => [X(), AT()],
    addTaskAction: () => [X(), {}],
    updateTaskAction: () => [X(), {}, AT()],
    discardCompanyFileAction: () => [X()],
    removeTaskAction: () => [X()],
    moveTaskAction: () => [X(), "up"],
  },
  [`${APP}/receipts/(mine)/check/[id]/actions.ts`]: {
    saveReceiptAction: () => [X(), { vendor: "Made by staff", date: "2027-01-01", total: "1.00", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "own", splits: [], suggestedAccountId: null }],
    deleteReceiptAction: () => [X()],
    setReceiptPaidByAction: () => [X(), "own"],
    putBackReceiptAction: () => [X()],
    readReceiptAgainAction: () => [X()],
  },
  // Story 21.12: the person's own saved filters, which Staff may use; closed with the module (receipts-rest.test.ts).
  [`${APP}/receipts/(mine)/filter-actions.ts`]: "open",
  [`${APP}/receipts/hand-in/actions.ts`]: {
    handInAction: () => [{ receiptIds: [X()], tripIds: [], totalCents: 1 }],
    takeBackAction: () => [X()],
    setReceiptAccountAction: () => [X(), X()],
    handInMileageAction: () => [{ from: "", to: "", tripIds: [X()], totalCents: 1 }],
    emailReceiptsAction: () => [{ key: X(), receiptIds: [X()], totalCents: 1, summary: true, order: "date", mark: true }],
    emailMileageAction: () => [{ key: X(), from: "", to: "", tripIds: [X()], totalCents: 1 }],
    setMyReportEmailsAction: () => ["office@example.org"],
  },
  [`${APP}/receipts/finance/actions.ts`]: {
    markPaidBackAction: () => [X()],
    undoPaidBackAction: () => [X()],
    sendBackAction: () => [X(), X(), "x"],
  },
  [`${APP}/settings/receipts/actions.ts`]: {
    addAccountAction: () => [{ year: 2027, number: "1000", name: "x", group: "" }],
    renameAccountAction: () => [X(), { name: "x", group: "" }],
    setAccountRetiredAction: () => [X(), true],
    addChartYearAction: () => [{ year: 2027, copyFrom: null }],
    previewImportAction: () => [{ year: 2027, mode: "add", text: "1000 x" }],
    applyImportAction: () => [{ year: 2027, mode: "add", text: "1000 x", expected: "x" }],
    saveMileageRateAction: () => [null, { from: "2027-01-01", to: "", rate: "0.5" }],
    confirmMileageRateAction: () => [],
    setRateCheckMonthsAction: () => [3],
    searchChurchPlacesAction: () => ["chapel"],
    setChurchPlaceAction: () => [null],
    setChurchReportEmailsAction: () => ["office@example.org"],
  },
  [`${APP}/settings/templates/actions.ts`]: {
    createTemplateAction: () => [{ name: "n", kind: "other", subject: "s", body: "b" }],
    updateTemplateAction: () => [X(), { name: "n", kind: "other", subject: "s", body: "b" }, AT()],
    retireTemplateAction: () => [X(), AT()],
    restoreTemplateAction: () => [X(), AT()],
  },
  [`${APP}/settings/templates/automatic-actions.ts`]: {
    saveAutomaticEmailAction: () => ["application_received", { subject: "s", body: "b" }],
    resetAutomaticEmailAction: () => ["application_received"],
  },
  [`${APP}/settings/users/[id]/leaving-actions.ts`]: {
    handInForAction: () => [staffId, { count: 1, totalCents: 1 }],
    fillLeftReceiptAction: () => [staffId, X(), { accountId: "" }],
  },
  [`${APP}/settings/users/actions.ts`]: {
    addPeopleAction: () => [[{ email: "made@example.org", access: accessFor("admin") }]],
    updateUserAction: () => [staffId, { access: accessFor("admin"), was: accessFor("staff") }],
    inHandsAction: () => [staffId],
    setUserActiveAction: () => [null, form({ id: real.id, active: "false" })],
  },
  [`${APP}/settings/users/welcome-actions.ts`]: { sendWelcomeAction: () => [null, form({ id: real.id })] },
  [`${APP}/today/actions.ts`]: {
    laterAction: () => [{ subject: "application", id: A(), kinds: ["answer_needed"] }, false],
    todayDialogAction: () => [A()],
  },
};

describe("server actions, as Staff", () => {
  const found = [...files("app"), ...files("src")].filter((f) => /\.tsx?$/.test(f) && /^\s*["']use server["']/m.test(readFileSync(path.join(root, f), "utf8")));

  it("every server action file has a decision", () => {
    expect(found.sort()).toEqual(Object.keys(ACTIONS).sort());
  });

  it("light or dark: signed out is sent to sign in; Staff keep a known choice in their own browser only", async () => {
    const { setAppearanceAction } = await import("@/app/(staff)/appearance-action");
    const cookie = request.cookie;
    request.kept.length = 0;
    try {
      request.cookie = "";
      await expect(setAppearanceAction("dark")).rejects.toMatchObject({ digest: expect.stringContaining("/sign-in") });
      expect(request.kept).toEqual([]);
    } finally {
      request.cookie = cookie;
    }
    const before = await snapshot();
    await setAppearanceAction("dark");
    await setAppearanceAction("anything else");
    expect(request.kept.map(([name, value]) => [name, value])).toEqual([["appearance", "dark"], ["appearance", "device"]]);
    expect(await snapshot()).toEqual(before);
  });

  for (const [file, decision] of Object.entries(ACTIONS)) {
    if (typeof decision === "string") continue;
    it(file, async () => {
      const exported = (await import(path.join(root, file))) as Record<string, (...args: unknown[]) => Promise<unknown>>;
      expect(Object.keys(exported).sort()).toEqual(Object.keys(decision).sort());
      const problems: string[] = [];
      for (const [name, args] of Object.entries(decision)) {
        const before = await snapshot();
        const events = (await staffEvents()).length;
        let outcome: unknown;
        try {
          outcome = await exported[name](...args());
        } catch (error) {
          // A thrown refusal is a refusal; so is nothing else.
          outcome = error instanceof AccessRefusedError ? "refused" : `threw ${String(error)}`;
        }
        const added = (await staffEvents()).slice(events);
        const said = JSON.stringify(outcome ?? null);
        // The gate, not a form check, turned it down: it is in the access log as refused.
        if (!added.some((e) => e.outcome === "refused")) problems.push(`${name}: no refusal recorded (${said})`);
        if (added.some((e) => e.outcome === "allowed")) problems.push(`${name}: recorded as allowed`);
        if (/"ok":true/.test(said) || said.startsWith('"threw')) problems.push(`${name}: ${said}`);
        if (SECRETS.some((secret) => said.includes(secret))) problems.push(`${name}: returned hiring data`);
        if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) problems.push(`${name}: changed the database`);
      }
      expect(problems).toEqual([]);
    });
  }
});
