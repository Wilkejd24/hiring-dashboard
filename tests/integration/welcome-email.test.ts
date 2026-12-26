// Story 19.24: the welcome email for a new person.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sendWelcomeTo } from "@/app/(staff)/settings/users/welcome";
import { addPeopleAction } from "@/app/(staff)/settings/users/actions";
import { listUsers, setUserActive, updateUser } from "@/data/access/users";
import { lastWelcomeSent } from "@/data/access/welcome";
import type { UserActor } from "@/data/access";
import type { FullAccess } from "@/data/identity/permissions";
import { accessFor, actorFor, addUser, auditEvents, clearEmails, readEmails, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

let admin: UserActor;

const added = async ({ email, name, welcome, access = accessFor("staff") }: { email: string; name?: string; welcome?: "on"; access?: FullAccess }) => {
  const result = await addPeopleAction([{ email, name, access }], welcome === "on");
  if (!result.ok) throw new Error("not added");
  const person = (await listUsers(admin)).find((u) => u.email === email)!;
  return { id: person.id, notEmailed: result.data.notEmailed };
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
    expect(person.notEmailed).toEqual([]);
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
    expect(await readEmails()).toEqual([]);
    expect(await lastWelcomeSent(admin, person.id)).toBeNull();
  });

  it("a send that fails leaves them added, and can be tried again", async () => {
    vi.stubEnv("EMAIL_CAPTURE_FILE", "/dev/null/no");
    const person = await added({ email: "later@example.org", welcome: "on" });
    expect(person.notEmailed).toHaveLength(1);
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
  it("only the modules chosen for them, by the same check as their menu", async () => {
    const textFor = async (email: string, access: FullAccess) => {
      await clearEmails();
      await added({ email, welcome: "on", access });
      return (await readEmails())[0]!.text;
    };
    expect(await textFor("closed@example.org", accessFor("staff"))).not.toMatch(/what you can open|Receipts|Communications|Hiring|Onboarding/);
    const staff = await textFor("open@example.org", accessFor("staff", { receiptsLevel: "own" }));
    expect(staff).toContain("- Receipts: hand in receipts and mileage");
    expect(staff).not.toMatch(/Communications|Hiring|Onboarding/);
    const several = await textFor("iv@example.org", accessFor("interviewer", { onboardingLevel: "off", communicationsLevel: "view" }));
    expect(several).toContain("- Hiring: see roles and candidates");
    expect(several).toContain("- Communications: ");
    expect(several).not.toMatch(/Onboarding|Receipts/);
  });

  it("follows a level changed since they were added", async () => {
    const person = await added({ email: "changed@example.org", access: accessFor("staff", { receiptsLevel: "own" }) });
    expect(await updateUser(admin, person.id, { access: accessFor("staff", { onboardingLevel: "view" }) })).toMatchObject({ ok: true });
    expect(await sendWelcomeTo(admin, person.id)).toBe("sent");
    const [email] = await readEmails();
    expect(email!.text).toContain("- Onboarding: ");
    expect(email!.text).not.toContain("- Receipts: ");
  });

  it("each of several people gets their own", async () => {
    const result = await addPeopleAction([{ email: "one@example.org", access: accessFor("staff", { receiptsLevel: "own" }) }, { email: "two@example.org", access: accessFor("staff", { communicationsLevel: "view" }) }], true);
    expect(result).toMatchObject({ ok: true, data: { notEmailed: [] } });
    const emails = await readEmails();
    expect(emails.map((e) => [e.to, /- Receipts/.test(e.text), /- Communications/.test(e.text)])).toEqual([["one@example.org", true, false], ["two@example.org", false, true]]);
  });

  it("shows a name with < in it as text", async () => {
    await added({ email: "angle@example.org", name: "<b>Bo", welcome: "on" });
    const [email] = await readEmails();
    expect(email.html).toContain("Hi &lt;b&gt;Bo,");
    expect(email.html).not.toContain("<b>Bo");
    expect(email.text).toContain("Hi <b>Bo,");
  });
});
