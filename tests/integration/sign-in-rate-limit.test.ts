import { beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/data/identity/auth";
import { session } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { TEST_BASE_URL } from "./test-env";
import { addUser, clearEmails, linkFrom, readEmails, resetDatabase } from "./helpers";

/** The sign-in limit is kept per `cf-connecting-ip`, the address Cloudflare sets, and no session keeps it. */
const EMAIL = "admin@example.org";

const linkRequest = (headers: Record<string, string>) =>
  new Request(`${TEST_BASE_URL}/api/auth/sign-in/magic-link`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: TEST_BASE_URL, ...headers },
    body: JSON.stringify({ email: EMAIL, callbackURL: "/", errorCallbackURL: "/sign-in" }),
  });

describe("the sign-in limit and the client's address", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: EMAIL, appRole: "admin" });
  });

  it("gives two addresses their own count, and a sent x-forwarded-for changes nothing", async () => {
    const auth = createAuth(getDb(), { rateLimit: { enabled: true } });
    const status = async (headers: Record<string, string>) => (await auth.handler(linkRequest(headers))).status;
    const first = { "cf-connecting-ip": "203.0.113.10" };
    // The magic-link plugin allows five requests a minute; each one here claims another x-forwarded-for.
    for (let i = 1; i <= 5; i++) expect(await status({ ...first, "x-forwarded-for": `198.51.100.${i}` })).toBe(200);
    expect(await status({ ...first, "x-forwarded-for": "198.51.100.6" })).toBe(429);
    expect(await status(first)).toBe(429);
    expect(await status({ "cf-connecting-ip": "203.0.113.11", "x-forwarded-for": "198.51.100.1" })).toBe(200);
  });

  it("stores no address on the session", async () => {
    const auth = createAuth(getDb());
    const headers = { "cf-connecting-ip": "203.0.113.20", "x-forwarded-for": "198.51.100.9" };
    expect((await auth.handler(linkRequest(headers))).status).toBe(200);
    const [message] = await readEmails();
    await auth.handler(new Request(linkFrom(message), { headers, redirect: "manual" }));
    const rows = await getDb().select().from(session);
    expect(rows).toHaveLength(1);
    expect(rows[0].ipAddress).toBeNull();
  });
});
