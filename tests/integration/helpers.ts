import { readFile, rm } from "node:fs/promises";
import { asc, eq, sql } from "drizzle-orm";
import { actorFromSession, type UserActor } from "@/data/access";
import { v7 as uuidv7 } from "uuid";
import { auditEvent, user, type AppRole } from "@/data/core/schema";
import type { FullAccess } from "@/data/identity/permissions";
import { handleAuthRequest } from "@/data/identity/auth-routes";
import { messageTemplate } from "@/data/comms/schema";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { STARTER_TASKS, STARTER_TEMPLATE_ID, STARTER_TEMPLATE_NAME } from "@/data/hiring/onboarding-template-model";
import { onboardingTemplate, onboardingTemplateTask } from "@/data/hiring/schema";
import { offboardingStep } from "@/data/offboarding/schema";
import { STARTER_STEPS } from "@/data/offboarding/starter-steps";
import { createDb, getDb, type Db } from "@/data/platform/db";
import { captureFile } from "@/data/platform/email";
import { TEST_BASE_URL, TEST_DATABASE_URL } from "./test-env";

export type CapturedEmail = { to: string; from: string; subject: string; text: string; html: string };

let owner: Db | undefined;

/**
 * The test database as the owner role, for what the app role may not do:
 * resetting tables (TRUNCATE), test triggers and other schema changes. The app
 * itself (getDb) connects as `hiring_app`.
 */
export function ownerDb(): Db {
  owner ??= createDb({ connectionString: TEST_DATABASE_URL, max: 2 }).db;
  return owner;
}

export async function resetDatabase() {
  openTo.receipts = "nobody";
  openTo.communications = "nobody";
  held.clear();
  await ownerDb().execute(
    sql`TRUNCATE TABLE "purge_failure", "communication_level", "communication_place", "receipt_settings", "receipt_chart_year", "receipt_account", "receipt", "receipt_split", "receipt_line_item", "receipt_file", "receipt_reading", "receipt_trip", "receipt_usual_trip", "receipt_mileage_rate", "receipt_hand_in", "receipt_hand_in_item", "receipt_account_choice", "receipt_person", "portal_link", "portal_notice", "inbound_email", "storage_deletion", "purge_run", "legal_hold", "safeguard_check", "share_link_viewer", "share_link_application", "share_link", "assessment_result", "step_submission", "candidate_step", "application_form_answer", "applicant_link", "intake_attempt", "logged_contact", "message", "message_template", "onboarding_template_task", "onboarding_template", "offboarding_step", "staff_job", "possession", "company_file", "document_text", "application_document", "document", "candidate_writeup", "committee_feedback", "application_vote", "note", "application_history", "application", "role_setup_version", "role", "person", "audit_event", "session", "account", "verification", "user" CASCADE`,
  );
  // The starter templates come from migration 0012_messages; put them back as a fresh database has them.
  await ownerDb().insert(messageTemplate).values(STARTER_TEMPLATES.map((t) => ({ ...t })));
  // Likewise the starter onboarding template (migration 0029_onboarding_templates, E08-REQ-20).
  await ownerDb().insert(onboardingTemplate).values({ id: STARTER_TEMPLATE_ID, name: STARTER_TEMPLATE_NAME });
  await ownerDb()
    .insert(onboardingTemplateTask)
    .values(
      STARTER_TASKS.map((t, i) => ({
        id: t.id,
        templateId: STARTER_TEMPLATE_ID,
        position: i + 1,
        title: t.title,
        details: t.details,
        assigneeKind: t.assigneeKind,
        hireTaskKind: t.hireTaskKind,
        dueDay: t.dueDay,
        onlyIfMinors: t.onlyIfMinors,
      })),
    );
  // And the offboarding list (migration 0094_offboarding_steps).
  await ownerDb().insert(offboardingStep).values(STARTER_STEPS.map((s) => ({ ...s })));
  // And the places things go out, with their weeks (migrations 0078 and 0081), as `global-setup.ts` kept them.
  await ownerDb().execute(sql`INSERT INTO communication_place SELECT * FROM starters.communication_place`);
  await ownerDb().execute(sql`INSERT INTO communication_level SELECT * FROM starters.communication_level`);
}

export async function clearEmails() {
  await rm(captureFile(), { force: true });
}

export async function readEmails(): Promise<CapturedEmail[]> {
  try {
    const raw = await readFile(captureFile(), "utf8");
    return raw.split("\n").filter(Boolean).map((line) => JSON.parse(line) as CapturedEmail);
  } catch {
    return [];
  }
}

/**
 * What each module was open to before story 19.22, kept as a way for a test to say who has what. A person's levels follow
 * from it exactly as migration 0087 worked them out.
 */
export type OpenTo = "nobody" | "admins" | "everyone";
const openTo: Record<"receipts" | "communications", OpenTo> = { receipts: "nobody", communications: "nobody" };

export function levelsFor(appRole: AppRole, communicationsAccess = false): Levels {
  const admin = appRole === "admin";
  const opened = (to: OpenTo) => to === "everyone" || (to === "admins" && admin);
  return {
    onboardingLevel: admin || appRole === "hiring_manager" ? "manage" : appRole === "interviewer" ? "view" : "off",
    receiptsLevel: !opened(openTo.receipts) ? "off" : admin ? "setup" : "own",
    communicationsLevel: !opened(openTo.communications) ? "off" : admin || communicationsAccess ? "manage" : "view",
  };
}
type Levels = Pick<FullAccess, "onboardingLevel" | "receiptsLevel" | "communicationsLevel">;

/** A whole access as `createUser` and `updateUser` take it. */
export const accessFor = (appRole: AppRole, more: Partial<FullAccess> = {}): FullAccess => ({ appRole, ...levelsFor(appRole), financeAccess: false, ...more });

/** The actors a test holds. A page builds one on every request, so a fixture that changes access brings them up to date. */
const held = new Map<string, UserActor[]>();

async function setLevels(only?: string) {
  const rows = await getDb().select().from(user);
  for (const row of rows.filter((r) => !only || r.id === only)) {
    const levels = levelsFor(row.appRole, row.communicationsAccess);
    await getDb().update(user).set(levels).where(eq(user.id, row.id));
    for (const actor of held.get(row.id) ?? []) Object.assign(actor, levels, { financeAccess: row.financeAccess, communicationsAccess: row.communicationsAccess });
  }
}

/** Gives Receipts to nobody, the admins or everyone, now and for whoever is added later. */
export async function giveReceiptsTo(to: OpenTo) {
  openTo.receipts = to;
  await setLevels();
}
export async function giveCommunicationsTo(to: OpenTo) {
  openTo.communications = to;
  await setLevels();
}
export async function setFinance(userId: string, financeAccess: boolean) {
  await getDb().update(user).set({ financeAccess }).where(eq(user.id, userId));
  await setLevels(userId);
}
/** Manage in Communications, or back to what everyone has. */
export async function setCommunicationsManager(userId: string, communicationsAccess: boolean) {
  await getDb().update(user).set({ communicationsAccess }).where(eq(user.id, userId));
  await setLevels(userId);
}

export async function addUser(fields: { email: string; name?: string; appRole?: AppRole; active?: boolean } & Partial<Levels>) {
  const now = new Date();
  const appRole = fields.appRole ?? "hiring_manager";
  const levels = levelsFor(appRole);
  const [row] = await getDb()
    .insert(user)
    .values({
      id: uuidv7(),
      email: fields.email,
      name: fields.name ?? "Test User",
      appRole,
      onboardingLevel: fields.onboardingLevel ?? levels.onboardingLevel,
      receiptsLevel: fields.receiptsLevel ?? levels.receiptsLevel,
      communicationsLevel: fields.communicationsLevel ?? levels.communicationsLevel,
      active: fields.active ?? true,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return row;
}

/** POSTs to the sign-in endpoint through the browser-facing route's allow-list. */
/** `cookie`: what the asking browser already holds. */
export async function postLinkRequest(email: string, cookie = "") {
  return handleAuthRequest(
    new Request(`${TEST_BASE_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_BASE_URL, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ email, callbackURL: "/", errorCallbackURL: "/sign-in" }),
    }),
  );
}

export function linkFrom(email: CapturedEmail): string {
  const match = email.text.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/);
  if (!match) throw new Error(`No sign-in link in email: ${email.text}`);
  return match[0];
}

/** Opens a sign-in link (GET) as a browser would, without following the redirect. */
export async function openLink(link: string) {
  return handleAuthRequest(new Request(link, { method: "GET", redirect: "manual" }));
}

export function sessionCookie(response: Response): string | null {
  const cookie = response.headers
    .getSetCookie()
    .find((c) => c.startsWith("better-auth.session_token=") && !c.startsWith("better-auth.session_token=;"));
  return cookie ? cookie.split(";")[0] : null;
}

export async function getSessionWith(cookie: string) {
  const response = await handleAuthRequest(
    new Request(`${TEST_BASE_URL}/api/auth/get-session`, { headers: { cookie } }),
  );
  return { response, body: (await response.json()) as null | { user: Record<string, unknown>; session: Record<string, unknown> } };
}

/** Requests a link for an active user and signs in with it. */
export async function signIn(email: string) {
  await clearEmails();
  await postLinkRequest(email);
  const [message] = await readEmails();
  const response = await openLink(linkFrom(message));
  const cookie = sessionCookie(response);
  if (!cookie) throw new Error(`Sign-in failed: ${response.status} ${response.headers.get("location")}`);
  return cookie;
}

/** The actor a staff page would build for this user row. */
export function actorFor(row: { id: string; name: string; email: string; appRole: AppRole; financeAccess?: boolean; communicationsAccess?: boolean } & Partial<Levels>): UserActor {
  const levels = levelsFor(row.appRole, row.communicationsAccess);
  const actor = actorFromSession({
    userId: row.id,
    name: row.name,
    email: row.email,
    appRole: row.appRole,
    onboardingLevel: row.onboardingLevel ?? levels.onboardingLevel,
    receiptsLevel: row.receiptsLevel ?? levels.receiptsLevel,
    communicationsLevel: row.communicationsLevel ?? levels.communicationsLevel,
    financeAccess: row.financeAccess ?? false,
    communicationsAccess: row.communicationsAccess ?? false,
  });
  held.set(row.id, [...(held.get(row.id) ?? []), actor]);
  return actor;
}

/** All audit events, oldest first. */
/** A value as text, without its random ids and times: their digits and letters can spell what a test looks for. */
export function textOf(value: unknown): string {
  return JSON.stringify(value)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, "<time>");
}

export async function auditEvents() {
  return getDb().select().from(auditEvent).orderBy(asc(auditEvent.occurredAt), asc(auditEvent.id));
}

/** A role created and opened by `actor` (a hiring manager or admin). */
export async function openRole(actor: UserActor, title = "Youth Pastor", flags: { worksWithMinors?: boolean } = {}) {
  const { createRole, changeRoleStatus } = await import("@/data/access/roles");
  const created = await createRole(actor, { title, worksWithMinors: false, ...flags });
  if (!created.ok) throw new Error(`createRole failed: ${created.error.message}`);
  const opened = await changeRoleStatus(actor, created.data.id, { to: "open" });
  if (!opened.ok) throw new Error(`open failed: ${opened.error.message}`);
  return created.data;
}

/** Adds a candidate and returns the new application id (confirming a same-person match). */
export async function addCandidateOk(actor: UserActor, roleId: string, input: Record<string, unknown>) {
  const { addCandidate } = await import("@/data/access/candidates");
  const result = await addCandidate(actor, roleId, { ...input, confirmSamePerson: true });
  if (!result.ok || result.data.status !== "created") throw new Error(`addCandidate failed: ${JSON.stringify(result)}`);
  return result.data.applicationId;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Epic 8: a calendar date (a hire's start date) is metadata, not text a person wrote. */
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * AD-15: audit details may hold only ids, enum values and counts. Returns the
 * detail values that are none of those (strings that are not a uuid or a known enum value).
 */
export function nonIdDetails(details: Record<string, unknown>, enums: ReadonlySet<string>): unknown[] {
  const bad: unknown[] = [];
  const visit = (value: unknown) => {
    if (value === null || typeof value === "number" || typeof value === "boolean") return;
    if (typeof value === "string") {
      if (!UUID.test(value) && !CALENDAR_DATE.test(value) && !enums.has(value)) bad.push(value);
      return;
    }
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value === "object") return Object.values(value as Record<string, unknown>).forEach(visit);
    bad.push(value);
  };
  visit(details);
  return bad;
}

/** Every Needs-you reason the actor sees, across their roles: the rules as the role page reads them. */
export async function needsReasons(actor: UserActor, now: Date = new Date()) {
  const { getRole, listRoles } = await import("@/data/access/roles");
  const out: { applicationId: string; key: string; label: string; action: string }[] = [];
  for (const r of await listRoles(actor)) {
    for (const [applicationId, reasons] of Object.entries((await getRole(actor, r.id, now))!.needsYou)) {
      out.push(...reasons.map((x) => ({ applicationId, ...x })));
    }
  }
  return out;
}
