import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as routePOST, GET as routeGET } from "@/app/api/auth/[...all]/route";
import { session, user } from "@/data/core/schema";
import { ALLOWED_AUTH_ROUTES, isAllowedAuthRoute } from "@/data/identity/auth-routes";
import { getDb } from "@/data/platform/db";
import { addUser, auditEvents, clearEmails, getSessionWith, readEmails, resetDatabase, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const EMAIL = "ivy@example.org";

function post(path: string, cookie: string, body: unknown = {}) {
  return new Request(`${TEST_BASE_URL}/api/auth${path}`, {
    method: "POST",
    headers: { cookie, origin: TEST_BASE_URL, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function get(path: string, cookie: string) {
  return new Request(`${TEST_BASE_URL}/api/auth${path}`, { headers: { cookie } });
}

async function userRow(id: string) {
  const [row] = await getDb().select().from(user).where(eq(user.id, id));
  return row;
}

describe("E01-REQ-11 / retro A4: the auth route forwards only allow-listed endpoints", () => {
  let ivyId: string;
  let cookie: string;

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" });
    ivyId = (await addUser({ email: EMAIL, name: "Ivy Interviewer", appRole: "interviewer" })).id;
    cookie = await signIn(EMAIL);
  });

  it("F-R1: a signed-in interviewer cannot rename themself through /update-user (403, name unchanged, no audit row)", async () => {
    const before = await auditEvents();
    const response = await routePOST(post("/update-user", cookie, { name: "Jane Admin" }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "forbidden" });
    expect((await userRow(ivyId)).name).toBe("Ivy Interviewer");
    expect(await auditEvents()).toEqual(before);
  });

  it("other self-service and unknown endpoints are refused with 403 and change nothing", async () => {
    const before = { row: await userRow(ivyId), sessions: await getDb().select().from(session), events: await auditEvents() };
    const requests = [
      post("/change-email", cookie, { newEmail: "evil@example.org" }),
      post("/delete-user", cookie, {}),
      get("/list-sessions", cookie),
      post("/revoke-sessions", cookie, {}),
      post("/sign-in/email", cookie, { email: EMAIL, password: "x" }),
      post("/sign-in/code", cookie, { code: "123456" }), // the sign-in form's server action only (story 19.21)
      post("/no-such-endpoint", cookie, {}),
      get("/no-such-endpoint", cookie),
      // Allowed paths with the wrong method.
      get("/sign-in/magic-link", cookie),
      post("/magic-link/verify", cookie, {}),
    ];
    for (const request of requests) {
      const handler = request.method === "GET" ? routeGET : routePOST;
      const response = await handler(request);
      expect(response.status, `${request.method} ${new URL(request.url).pathname}`).toBe(403);
    }
    expect(await userRow(ivyId)).toEqual(before.row);
    expect(await getDb().select().from(session)).toEqual(before.sessions);
    expect(await auditEvents()).toEqual(before.events);
    expect((await getSessionWith(cookie)).body?.user.email).toBe(EMAIL);
    expect(await readEmails()).toHaveLength(1); // only the sign-in link from beforeEach
  });

  it("the allowed endpoints still work through the route: get-session, sign-in link, sign-out", async () => {
    const current = await routeGET(get("/get-session", cookie));
    expect(current.status).toBe(200);
    expect(((await current.json()) as { user: { email: string } }).user.email).toBe(EMAIL);

    await clearEmails();
    const link = await routePOST(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_BASE_URL },
        body: JSON.stringify({ email: EMAIL, callbackURL: "/", errorCallbackURL: "/sign-in" }),
      }),
    );
    expect(link.status).toBe(200);
    expect(await readEmails()).toHaveLength(1);

    const out = await routePOST(post("/sign-out", cookie));
    expect(out.status).toBe(200);
    expect((await getSessionWith(cookie)).body).toBeNull();
  });

  it("the allow-list is exactly the four paths the app uses", () => {
    expect(ALLOWED_AUTH_ROUTES.map((r) => `${r.method} ${r.path}`).sort()).toEqual([
      "GET /get-session",
      "GET /magic-link/verify",
      "POST /sign-in/magic-link",
      "POST /sign-out",
    ]);
    expect(isAllowedAuthRoute("get", "/api/auth/get-session")).toBe(true);
    expect(isAllowedAuthRoute("GET", "/api/auth/get-session/")).toBe(false);
    expect(isAllowedAuthRoute("GET", "/api/authget-session")).toBe(false);
    expect(isAllowedAuthRoute("GET", "/get-session")).toBe(false);
  });
});
