// Story 19.24: the welcome email for a new person.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sendWelcomeTo } from "@/app/(staff)/settings/users/welcome";
import { addUserAction } from "@/app/(staff)/settings/users/actions";
import { setCommunicationsOpenTo } from "@/src/access/communications-settings";
import { setReceiptsOpenTo } from "@/src/access/receipts-setup";
import { listUsers, setUserActive } from "@/src/access/users";
import { lastWelcomeSent } from "@/src/access/welcome";
import type { UserActor } from "@/src/access";
import { actorFor, addUser, auditEvents, clearEmails, readEmails, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

let admin: UserActor;

const add = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ appRole: "staff", ...fields })) data.set(key, value);
  return addUserAction(null, data);
};
const added = async (fields: Record<string, string>) => {
  const result = await add(fields);
  if (!result?.ok) throw new Error("not added");
  return result.data;
};
const welcomeEvents = async () => (await auditEvents()).filter((e) => e.action === "user.welcome_sent");

beforeAll(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", appRole: "admin", name: "Ada Admin" }));
  request.cookie = await signIn("admin@example.org");
});
beforeEach(clearEmails);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("adding a person", () => {
  it("ticked: one email to their address, with no sign-in link or token", async () => {
    const person = await added({ email: "sam@example.org", name: "Sam Rivers", welcome: "on" });
    expect(person.welcome).toBe("sent");
    const emails = await readEmails();
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.to).toBe("sam@example.org");
    expect(email.subject).toBe("Welcome to the Christ Community Church staff portal");
    expect(email.text).toContain("Hi Sam,");
    expect(email.text).toContain("Ada Admin added you to our staff portal.");
    expect(email.text).toContain("Type this email address: sam@example.org");
    expect(email.text).toContain("The portal emails you a 6-digit code. Type it on that same page.");
    expect(email.text).toContain("Open the staff portal: http://localhost:3000/sign-in");
    expect(email.html).toContain('href="http://localhost:3000/sign-in"');
    // The words about a code, never one.
    expect(email.text).not.toMatch(/\b\d{6}\b/);
    expect(email.text + email.html).not.toMatch(/token|magic-link|api\/auth|[?&]code=/i);
    const [event] = await welcomeEvents();
    expect(event).toMatchObject({ actorUserId: admin.userId, recordId: person.id, outcome: "allowed", details: { email: "sam@example.org", name: "Sam Rivers" } });
  });

  it("unticked: nothing is sent", async () => {
    const person = await added({ email: "quiet@example.org" });
    expect(person.welcome).toBeUndefined();
    expect(await readEmails()).toEqual([]);
    expect(await lastWelcomeSent(admin, person.id)).toBeNull();
  });

  it("a send that fails leaves them added, and can be tried again", async () => {
    vi.stubEnv("EMAIL_CAPTURE_FILE", "/dev/null/no");
    const person = await added({ email: "later@example.org", welcome: "on" });
    expect(person.welcome).toBe("failed");
    expect((await listUsers(admin)).map((u) => u.email)).toContain("later@example.org");
    expect(await lastWelcomeSent(admin, person.id)).toBeNull();
    vi.unstubAllEnvs();
    expect(await sendWelcomeTo(admin, person.id)).toBe("sent");
    expect(await readEmails()).toHaveLength(1);
  });
});

describe("sending it from their page", () => {
  it("two presses at once send one email; after a minute it can go again", async () => {
    const person = await addUser({ email: "twice@example.org", appRole: "staff" });
    expect((await Promise.all([sendWelcomeTo(admin, person.id), sendWelcomeTo(admin, person.id)])).sort()).toEqual(["held", "sent"]);
    expect(await readEmails()).toHaveLength(1);
    const first = await lastWelcomeSent(admin, person.id);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    expect(await sendWelcomeTo(admin, person.id)).toBe("sent");
    expect(await readEmails()).toHaveLength(2);
    expect((await lastWelcomeSent(admin, person.id))!.getTime()).toBeGreaterThan(first!.getTime());
  });

  it("refuses without permission, and records it", async () => {
    const other = await addUser({ email: "plain@example.org", appRole: "hiring_manager" });
    const target = await addUser({ email: "target@example.org", appRole: "staff" });
    expect(await sendWelcomeTo(actorFor(other), target.id)).toBe("refused");
    await expect(lastWelcomeSent(actorFor(other), target.id)).rejects.toThrow();
    expect(await readEmails()).toEqual([]);
    expect((await welcomeEvents()).filter((e) => e.actorUserId === other.id).map((e) => e.outcome)).toEqual(["refused"]);
  });

  it("refuses someone whose access is off, and records it", async () => {
    const gone = await addUser({ email: "gone@example.org", appRole: "staff" });
    await setUserActive(admin, gone.id, false);
    expect(await sendWelcomeTo(admin, gone.id)).toBe("refused");
    expect(await readEmails()).toEqual([]);
    expect((await welcomeEvents()).filter((e) => e.recordId === gone.id).map((e) => [e.outcome, e.details.rule])).toEqual([["refused", "access_off"]]);
  });
});

describe("what the email names", () => {
  const textFor = async (email: string, appRole: "staff" | "interviewer") => {
    const person = await addUser({ email, appRole });
    await clearEmails();
    expect(await sendWelcomeTo(admin, person.id)).toBe("sent");
    return (await readEmails())[0].text;
  };

  it("only what they can open today", async () => {
    const closed = await textFor("closed@example.org", "staff");
    expect(closed).not.toMatch(/what you can open|Receipts|Communications|Hiring|Onboarding/);

    await setReceiptsOpenTo(admin, "everyone");
    await setCommunicationsOpenTo(admin, "admins");
    const staff = await textFor("open@example.org", "staff");
    expect(staff).toContain("- Receipts: hand in receipts and mileage");
    expect(staff).not.toMatch(/Communications|Hiring|Onboarding/);
    const interviewer = await textFor("iv@example.org", "interviewer");
    expect(interviewer).toContain("- Hiring: see roles and candidates");
    expect(interviewer).toContain("- Onboarding: ");
    expect(interviewer).not.toContain("Communications");
  });

  it("shows a name with < in it as text", async () => {
    await added({ email: "angle@example.org", name: "<b>Bo", welcome: "on" });
    const [email] = await readEmails();
    expect(email.html).toContain("Hi &lt;b&gt;Bo,");
    expect(email.html).not.toContain("<b>Bo");
    expect(email.text).toContain("Hi <b>Bo,");
  });
});
