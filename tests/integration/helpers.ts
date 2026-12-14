import { readFile, rm } from "node:fs/promises";
import { asc, sql } from "drizzle-orm";
import { actorFromSession, type Actor } from "@/src/access";
import { v7 as uuidv7 } from "uuid";
import { auditEvent, user, type AppRole } from "@/src/core/schema";
import { handleAuthRequest } from "@/src/identity/auth-routes";
import { getDb } from "@/src/platform/db";
import { captureFile } from "@/src/platform/email";
import { TEST_BASE_URL } from "./test-env";

export type CapturedEmail = { to: string; from: string; subject: string; text: string; html: string };

export async function resetDatabase() {
  await getDb().execute(sql`TRUNCATE TABLE "audit_event", "session", "account", "verification", "user" CASCADE`);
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

export async function addUser(fields: { email: string; name?: string; appRole?: AppRole; active?: boolean }) {
  const now = new Date();
  const [row] = await getDb()
    .insert(user)
    .values({
      id: uuidv7(),
      email: fields.email,
      name: fields.name ?? "Test User",
      appRole: fields.appRole ?? "hiring_manager",
      active: fields.active ?? true,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return row;
}

/** POSTs to the sign-in endpoint through the browser-facing route's allow-list. */
export async function postLinkRequest(email: string) {
  return handleAuthRequest(
    new Request(`${TEST_BASE_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_BASE_URL },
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
export function actorFor(row: { id: string; name: string; email: string; appRole: AppRole }): Actor {
  return actorFromSession({ userId: row.id, name: row.name, email: row.email, appRole: row.appRole });
}

/** All audit events, oldest first. */
export async function auditEvents() {
  return getDb().select().from(auditEvent).orderBy(asc(auditEvent.occurredAt), asc(auditEvent.id));
}
