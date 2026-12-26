// Shared setup for the Google Calendar tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, vi } from "vitest";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { FAKE_REFRESH_TOKEN } from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { setGoogleCalendarServiceForTests, setRetryDelaysForTests } from "@/data/platform/google-calendar/retrying-transport";
import { seal } from "@/data/platform/secret-box";
import { addUser, ownerDb, resetDatabase } from "./helpers";

export const KEY = Buffer.alloc(32, 5).toString("base64");

export const ENV = { GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret", GOOGLE_TOKEN_KEY: KEY };

export let dir: string;

export const saved: Record<string, string | undefined> = {};

export async function connectRow(token = FAKE_REFRESH_TOKEN) {
  const hm = await addUser({ email: "hm@example.org", appRole: "hiring_manager" });
  const id = "0193a000-0000-7000-8000-0000000000aa";
  await getDb().insert(calendarConnection).values({
    id,
    provider: "google",
    googleEmail: "church@example.org",
    scopes: GOOGLE_SCOPES,
    refreshTokenSealed: await seal(token, KEY, connectionAad(id)),
    status: "connected",
    connectedBy: hm.id,
    connectedAt: new Date(),
  });
  return id;
}

export const rowOf = async () => (await getDb().select().from(calendarConnection))[0];

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    await ownerDb().execute(sql`TRUNCATE TABLE "calendar_connection"`);
    dir = mkdtempSync(join(tmpdir(), "gcal-"));
    for (const name of [...Object.keys(ENV), "GOOGLE_CALENDAR_TRANSPORT", "GOOGLE_FAKE_FILE"]) saved[name] = process.env[name];
    Object.assign(process.env, ENV, { GOOGLE_CALENDAR_TRANSPORT: "fake", GOOGLE_FAKE_FILE: join(dir, "fake.json") });
    setRetryDelaysForTests([0, 0]);
  });

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    setGoogleCalendarServiceForTests(null);
    setRetryDelaysForTests(null);
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });
}
