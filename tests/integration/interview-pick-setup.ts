// Shared setup for the interview-pick tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { offerInterview } from "@/data/access/interview-offers";
import { confirmRequestedInterview } from "@/data/access/interview-confirm";
import { pickTime as pickTwo } from "@/data/access/interview-pick";
import { calendarConnection, interview, interviewSlot } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { readFakeState } from "@/data/platform/google-calendar/fake-state";
import { setMeetPollMsForTests } from "@/data/platform/google-calendar/events";
import { setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { seal } from "@/data/platform/secret-box";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } from "./helpers";

/**
 * Epic 14, story 14.5: the hiring manager offers times, the candidate picks. "Any of my open times"
 * (every free start, live) and "Only these times" (2 to 6 hand-picked). The Google fake is the
 * file-backed one the end-to-end server also uses; it never calls Google. Every person is made up.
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
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: opts.candidateEmail ?? "sam@example.org" });
  const kim = await addCandidateOk(hm, r.id, { name: "Kim Ortega", email: "kim@example.org" });
  if (opts.connected !== false) await connect(hmRow.id);
  return { hm, hmId: hmRow.id, pat, role: r, sam, kim, chad: actorFor(pat) };
}

/** A future start on the hour in church working time: `days` ahead, `hourUtc` UTC. */
export function startIn(days: number, hourUtc = 19): Date {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
}

export const slotsForm = (over: Record<string, unknown> = {}) => ({
  title: "Phone screen",
  lengthMinutes: 60,
  placeKind: "meet",
  place: "",
  note: "Bring a sample set list.",
  interviewerIds: [] as string[],
  offerMode: "slots",
  slots: [startIn(3).toISOString(), startIn(4).toISOString(), startIn(5).toISOString()],
  ...over,
});

export type Captured = { to: string; subject: string; text: string; replyTo?: string; attachments?: { filename: string; contentType: string; content: string }[] };

export const emails = async () => (await readEmails()) as unknown as Captured[];

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

/** The personal link's token from the newest email to `to`. */
export async function tokenFor(to: string): Promise<string> {
  const mails = (await emails()).filter((m) => m.to === to);
  const match = mails.at(-1)?.text.match(/\/my\/open\/([A-Za-z0-9_-]+)/);
  if (!match) throw new Error(`no link email to ${to}`);
  return match[1];
}

export async function offer(hm: UserActor, applicationId: string, over: Record<string, unknown> = {}) {
  const result = await offerInterview(hm, applicationId, slotsForm(over));
  if (!result.ok) throw new Error(`offer failed: ${JSON.stringify(result)}`);
  await flush();
  return result.data;
}

export const ctx = { ip: null };

/** A pick with a backup: another offered time (or the next day, when open), as the page requires when two are open. */
export async function pickTime(token: string, interviewId: string, startsAt: Date, context: typeof ctx) {
  const slots = await getDb().select().from(interviewSlot).where(eq(interviewSlot.interviewId, interviewId));
  const other = slots.map((s) => s.startsAt).find((s) => s.getTime() !== startsAt.getTime() && s.getTime() > Date.now());
  return pickTwo(token, interviewId, startsAt, context, other ?? new Date(startsAt.getTime() + 86_400_000));
}

/** The hiring manager's Confirm (the card's button): books the requested time. */
export const confirm = (hm: UserActor, interviewId: string) => confirmRequestedInterview(hm, interviewId, { source: "card" });

export const firstOf = async () => (await getDb().select().from(interview))[0];

export const googleInserts = async () => (await readFakeState()).calls.filter((c) => c.method === "POST" && c.path.endsWith("/events"));

/** The personal link's token of the candidate (Sam by default): the newest link email still in the capture, else the stored link's own. */
export async function tokenFor2(to = "sam@example.org"): Promise<string> {
  return tokenFor(to);
}

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
    await clearEmails();
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    dir = mkdtempSync(join(tmpdir(), "gcal-pick-"));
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
