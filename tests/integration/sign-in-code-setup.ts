// Shared setup for the sign-in code tests.

import { afterEach, beforeEach, vi } from "vitest";
import { session } from "@/data/core/schema";
import { signInWithCode } from "@/data/identity/sign-in";
import { SIGN_IN_REQUEST_COOKIE } from "@/data/identity/sign-in-code";
import { getDb } from "@/data/platform/db";
import { addUser, auditEvents, clearEmails, linkFrom, postLinkRequest, readEmails, resetDatabase } from "./helpers";

/** Story 19.21: the 6-digit code beside the emailed link. */
export const EMAIL = "manager@example.org";

export const NOBODY = "stranger@example.org";

export const IP = "203.0.113.5";

export const requestCookie = (response: Response) => response.headers.getSetCookie().find((c) => c.startsWith(`${SIGN_IN_REQUEST_COOKIE}=`)) ?? "";

export const headersFor = (cookie: string, ip = IP) => new Headers({ cookie, "cf-connecting-ip": ip });

export const codeIn = (email: { subject: string }) => email.subject.slice(0, 6);

export const other = (code: string, by = 1) => String((Number(code) + by) % 1_000_000).padStart(6, "0");

/** Asks in a new browser, or the one holding `held`: its cookie, and the email's code and link (none for an address nobody has). */
export async function ask(email = EMAIL, held = "") {
  await clearEmails();
  const response = await postLinkRequest(email, held);
  const [sent] = await readEmails();
  return { cookie: requestCookie(response).split(";")[0], code: sent ? codeIn(sent) : "000000", link: sent ? linkFrom(sent) : "" };
}

/** What the page says; null when signed in. */
export async function type(cookie: string, code: string, ip?: string) {
  const result = await signInWithCode({ code }, headersFor(cookie, ip));
  return result.ok ? null : result.error.message;
}

export const reasons = async () => (await auditEvents()).map((e) => [e.action, (e.details as { error?: string; reason?: string; method?: string }).error ?? (e.details as { reason?: string }).reason ?? (e.details as { method?: string }).method]);

export const sessions = async () => (await getDb().select().from(session)).length;

export let id: string;

export function suiteHooks() {
  beforeEach(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await resetDatabase();
    id = (await addUser({ email: EMAIL, appRole: "admin" })).id;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
}
