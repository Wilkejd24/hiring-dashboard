// Shared setup for the change and cancel tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { bookInterview } from "@/data/access/interviews";
import { calendarConnection, interview } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { setMeetPollMsForTests } from "@/data/platform/google-calendar/events";
import { setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { seal } from "@/data/platform/secret-box";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } from "./helpers";

/**
 * Epic 14, story 14.3: change and cancel an interview (Google and `.ics`), Reconnect needed, the outcome rules. The Google fake is the file-backed one the
 * end-to-end server also uses; it never calls Google. Every person here is made up.
 */

export const KEY = Buffer.alloc(32, 5).toString("base64");

export const OWNER_GOOGLE = "hana.calendar@gmail.example";

export let dir: string;

export let tasks: AfterResponseTask[] = [];

export const saved: Record<string, string | undefined> = {};

export async function flush() {
  const run = tasks;
  tasks = [];
  for (const task of run) await task();
}

export async function connect(userId: string) {
  const id = "0193a000-0000-7000-8000-0000000000bb";
  await getDb().insert(calendarConnection).values({
    id,
    provider: "google",
    googleEmail: OWNER_GOOGLE,
    scopes: GOOGLE_SCOPES,
    refreshTokenSealed: await seal("fake-refresh-token-7b2e4d", KEY, connectionAad(id)),
    status: "connected",
    connectedBy: userId,
    connectedAt: new Date(),
  });
}

export async function world(opts: { connected?: boolean; candidateEmail?: string } = {}) {
  const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
  const hm = actorFor(hmRow);
  const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
  const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: opts.candidateEmail ?? "sam@example.org" });
  if (opts.connected !== false) await connect(hmRow.id);
  return { hm, hmId: hmRow.id, pat, lee, role: r, sam, chad: actorFor(pat) };
}

/** A start in the future, on the quarter hour. */
export function startIn(days: number, hourUtc = 19): string {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

export const form = (over: Record<string, unknown> = {}) => ({
  title: "Phone screen",
  startsAt: startIn(3),
  lengthMinutes: 60,
  placeKind: "meet",
  place: "",
  note: "Bring a sample set list.",
  interviewerIds: [] as string[],
  mode: "google",
  force: false,
  ...over,
});

export type Captured = { to: string; subject: string; text: string; replyTo?: string; attachments?: { filename: string; contentType: string; content: string }[] };

export const emails = async () => (await readEmails()) as unknown as Captured[];

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

export async function firstInterview() {
  const [row] = await getDb().select().from(interview);
  return row;
}

/** Books and flushes; returns the interview row. Clears the captured emails and the fake's call log after. */
export async function booked(w: Awaited<ReturnType<typeof world>>, over: Record<string, unknown> = {}) {
  const result = await bookInterview(w.hm, w.sam, form(over));
  expect(result.ok, JSON.stringify(result)).toBe(true);
  await flush();
  const row = await firstInterview();
  await clearEmails();
  const state = await readFakeState();
  state.calls = [];
  await writeFakeState(state);
  return row;
}

export const changeForm = (row: { title: string; lengthMinutes: number; placeKind: string; place: string | null; note: string | null; startsAt: Date | null }, interviewerIds: string[], over: Record<string, unknown> = {}) => ({
  title: row.title,
  startsAt: row.startsAt!.toISOString(),
  lengthMinutes: row.lengthMinutes,
  placeKind: row.placeKind,
  place: row.place ?? "",
  note: row.note ?? "",
  interviewerIds,
  notify: false,
  ...over,
});

export const hourLater = (row: { startsAt: Date | null }) => new Date(row.startsAt!.getTime() + 3_600_000).toISOString();

export const patchCall = async () => (await readFakeState()).calls.find((c) => c.method === "PATCH");

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    dir = mkdtempSync(join(tmpdir(), "gcal-int-"));
    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY", "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE", "EMAIL_TRANSPORT"]) saved[name] = process.env[name];
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: "test-client-id",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
      GOOGLE_TOKEN_KEY: KEY,
      GOOGLE_CALENDAR_TRANSPORT: "fake",
      GOOGLE_FAKE_FILE: join(dir, "fake.json"),
    });
    setRetryDelaysForTests([0, 0]);
    setMeetPollMsForTests(1);
  });

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    setAfterResponseForTests(null);
    setRetryDelaysForTests(null);
    setMeetPollMsForTests(null);
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });
}
