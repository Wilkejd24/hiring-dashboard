// Shared setup for the calendar connection tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import { GET as callback } from "@/app/(staff)/settings/calendar/callback/route";
import { POST as connect } from "@/app/(staff)/settings/calendar/connect/route";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addUser, ownerDb, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

export const KEY = Buffer.alloc(32, 5).toString("base64");

export const ENV = { GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret", GOOGLE_TOKEN_KEY: KEY };

export const CALLBACK = `${TEST_BASE_URL}/settings/calendar/callback`;

export let dir: string;

export const saved: Record<string, string | undefined> = {};

export let warn: MockInstance<typeof console.warn>;

export let error: MockInstance<typeof console.error>;

export async function people() {
  const hm = await addUser({ email: "hm@example.org", name: "Hannah Manager", appRole: "hiring_manager" });
  const hm2 = await addUser({ email: "hm2@example.org", name: "Other Manager", appRole: "hiring_manager" });
  const admin = await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" });
  const ian = await addUser({ email: "ian@example.org", name: "Ian Interviewer", appRole: "interviewer" });
  return { hm, hm2, admin, ian, cookies: { hm: await signIn(hm.email), hm2: await signIn(hm2.email), admin: await signIn(admin.email), ian: await signIn(ian.email) } };
}

export const post = (cookie: string, extra: Record<string, string> = {}) =>
  connect(new Request(`${TEST_BASE_URL}/settings/calendar/connect`, { method: "POST", headers: { cookie, origin: TEST_BASE_URL, "sec-fetch-site": "same-origin", ...extra } }));

export const setCookies = (response: Response) => response.headers.getSetCookie();

export const oauthCookieValue = (response: Response) => setCookies(response).find((c) => c.startsWith("hd_gcal_oauth=") && !c.startsWith("hd_gcal_oauth=;"))?.split(";")[0].slice("hd_gcal_oauth=".length);

export const comeBack = (session: string, oauth: string | undefined, query: Record<string, string>) =>
  callback(
    new Request(`${CALLBACK}?${new URLSearchParams(query)}`, {
      headers: { cookie: oauth ? `${session}; hd_gcal_oauth=${oauth}` : session, "sec-fetch-site": "cross-site" },
    }),
  );

export async function rows() {
  return getDb().select().from(calendarConnection);
}

/** Connect through the route and the fake, as a browser would; returns the callback response. */
export async function connectThrough(sessionCookie: string, query: Record<string, string> = {}) {
  const started = await post(sessionCookie);
  expect(started.status).toBe(303);
  const target = new URL(started.headers.get("location")!);
  return comeBack(sessionCookie, oauthCookieValue(started), { code: target.searchParams.get("code")!, state: target.searchParams.get("state")!, ...query });
}

export const location = (response: Response) => response.headers.get("location") ?? "";

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection", "scheduling_settings"`);
    dir = mkdtempSync(join(tmpdir(), "gcal-conn-"));
    for (const name of [...Object.keys(ENV), "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE"]) saved[name] = process.env[name];
    Object.assign(process.env, ENV, { GOOGLE_CALENDAR_TRANSPORT: "fake", GOOGLE_FAKE_FILE: join(dir, "fake.json") });
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });
}
