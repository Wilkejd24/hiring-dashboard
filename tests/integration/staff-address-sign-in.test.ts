// Sign-in and links on the two addresses.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as connectCalendar } from "@/app/(staff)/settings/calendar/connect/route";
import { publicOrigin } from "@/app/(staff)/settings/website/kit";
import { applicantLinkUrl } from "@/data/access/applicant";
import { sendAsks } from "@/data/access/interview-asks";
import { bookInterview, icalUidFor } from "@/data/access/interviews";
import { sendMentionEmails } from "@/data/access/mentions";
import { writeNote } from "@/data/access/notes";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { interviewLink } from "@/data/http/interview-link";
import { createAuth } from "@/data/identity/auth";
import { handleAuthRequest } from "@/data/identity/auth-routes";
import { requestSignInLink } from "@/data/identity/sign-in";
import { getDb } from "@/data/platform/db";
import { redirectUri } from "@/data/platform/google-calendar/settings";
import { actorFor, addCandidateOk, addUser, clearEmails, linkFrom, openRole, readEmails, resetDatabase } from "./helpers";
import { JOBS, STAFF, ON, ask, setUpFile } from "./staff-address-setup";

setUpFile();

describe("sign-in", () => {
  const EMAIL = "manager@example.org";
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: EMAIL, name: "Mia Manager", appRole: "admin" });
    vi.stubEnv("BETTER_AUTH_URL", JOBS);
  });

  // A new instance each time: a deployed setting change starts a new Worker, while getAuth() keeps one per database client.
  const auth = () => createAuth(getDb());
  async function emailedLink() {
    await clearEmails();
    await requestSignInLink({ email: EMAIL }, new Headers(), auth());
    return linkFrom((await readEmails())[0]);
  }
  const open = async (link: string) => handleAuthRequest(new Request(link), auth());

  it("off: the link is on the jobs address, even when asked for on another host", async () => {
    const link = await emailedLink();
    expect(new URL(link).origin).toBe(JOBS);
    expect((await open(link)).headers.get("location")).toBe(`${JOBS}/`);
  });

  it("on: the link, the landing and the cookie are the staff address's alone", async () => {
    vi.stubEnv("STAFF_URL", STAFF);
    const link = await emailedLink();
    expect(new URL(link).origin).toBe(STAFF);
    const landed = await open(link);
    expect(landed.headers.get("location")).toBe(`${STAFF}/`);
    const cookie = landed.headers.getSetCookie().find((c) => c.startsWith("__Secure-better-auth.session_token="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).not.toMatch(/domain=/i);
  });

  it("a link sent before the switch works after it, and one sent after works once rolled back", async () => {
    const before = await emailedLink();
    vi.stubEnv("STAFF_URL", STAFF);
    const { to } = await ask(ON, before);
    expect(new URL(to!).origin).toBe(STAFF);
    const landed = await open(to!);
    expect(landed.headers.get("location")).toBe(`${STAFF}/`);
    expect(landed.headers.getSetCookie().join()).toContain("session_token=");

    const after = await emailedLink();
    vi.stubEnv("STAFF_URL", "");
    const back = await open(after);
    expect(back.headers.get("location")).toBe(`${JOBS}/`);
    expect(back.headers.getSetCookie().join()).toContain("session_token=");
  });

  it("the sign-in endpoints trust one origin: the jobs address until the switch, then the staff address only", async () => {
    // Better Auth does not check origins in a test environment, so this reads the list it would check them against.
    expect((await auth().$context).trustedOrigins).toEqual([JOBS]);
    vi.stubEnv("STAFF_URL", STAFF);
    expect((await auth().$context).trustedOrigins).toEqual([STAFF]);
  });
});

describe("links", () => {
  let tasks: AfterResponseTask[];
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    vi.stubEnv("BETTER_AUTH_URL", JOBS);
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it.each([
    ["off", "", JOBS],
    ["on", STAFF, STAFF],
  ])("%s: staff's go to the staff address, applicants' and committees' to the jobs address", async (_name, setting, staff) => {
    vi.stubEnv("STAFF_URL", setting);
    expect(redirectUri()).toBe(`${staff}/settings/calendar/callback`);
    expect(applicantLinkUrl("tok")).toBe(`${JOBS}/my/open/tok`);
    expect(publicOrigin()).toBe(JOBS);
    expect(icalUidFor("1")).toBe("interview-1@jobs.example.org");

    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
    const role = await openRole(hm, "Organist");
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    const textTo = async (to: string) => (await readEmails()).filter((m) => m.to === to).at(-1)!.text;

    const note = await writeNote(hm, sam, { body: "Ask @Pat Panel", mentions: [pat.id] });
    if (!note.ok) throw new Error("note");
    await sendMentionEmails(note.data.noteId, [pat.id]);
    expect(await textTo(pat.email)).toContain(`${staff}/roles/${role.id}/applications/${sam}?tab=activity`);
    expect(await textTo(pat.email)).toContain(`${staff}/alerts`);

    const at = new Date(Date.now() + 3 * 86_400_000);
    await sendAsks({
      interviewId: "0193a000-0000-7000-8000-0000000000aa", applicationId: sam, roleId: role.id, candidateName: "Sam Rivera", roleTitle: "Organist", typeName: null, title: "Interview",
      lengthMinutes: 30, startsAt: at, backupStartsAt: null, requestedAt: new Date(), recipients: [{ id: pat.id, name: pat.name, email: pat.email } as never], group: true, backupRound: false, inform: null,
    });
    const asked = await textTo(pat.email);
    for (const path of ["/interviews/confirm/", "/interviews/decline/", `/roles/${role.id}/applications/${sam}`]) expect(asked).toContain(`${staff}${path}`);

    // The invites sent by email: the candidate's link and the staff member's, from one booking.
    const start = new Date(Date.now() + 4 * 86_400_000);
    start.setUTCHours(19, 0, 0, 0);
    const booked = await bookInterview(hm, sam, { title: "Phone screen", startsAt: start.toISOString(), lengthMinutes: 60, placeKind: "in_person", place: "1 Example Street", note: "", interviewerIds: [hm.userId], mode: "ics", force: false });
    expect(booked.ok, JSON.stringify(booked)).toBe(true);
    for (const task of tasks.splice(0)) await task();
    expect(await textTo("sam@example.org")).toContain(`${JOBS}/my`);
    expect(await textTo("sam@example.org")).not.toContain(STAFF);
    expect(await textTo("hm@example.org")).toContain(`${staff}/roles/${role.id}/applications/${sam}`);
  });

  it("the one-click interview link asks for sign-in on the staff address once it is set, whatever host the request names", async () => {
    const landing = async () => (await interviewLink(new Request("https://other.example/interviews/confirm/tok"), "tok", "confirm")).headers.get("location");
    expect(await landing()).toBe("https://other.example/sign-in?next=%2Finterviews%2Fconfirm%2Ftok");
    vi.stubEnv("STAFF_URL", STAFF);
    expect(await landing()).toBe(`${STAFF}/sign-in?next=%2Finterviews%2Fconfirm%2Ftok`);
  });

  it("on: connecting a calendar is refused from a page of the jobs address", async () => {
    vi.stubEnv("STAFF_URL", STAFF);
    const from = (origin: string) => connectCalendar(new Request(`${STAFF}/settings/calendar/connect`, { method: "POST", headers: { host: "staff.example.org", origin } }));
    expect((await from(JOBS)).status).toBe(403);
    expect((await from(STAFF)).status).toBe(401); // this app's page, but nobody signed in
  });
});
