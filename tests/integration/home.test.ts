// Story 19.2: the portal home, rendered as the server sends it. Every person is made up.
import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { UserActor } from "@/src/access";
import { clearProgress, saveProgress } from "@/src/access/getting-started";
import { recordHire } from "@/src/access/moves";
import { writeNote } from "@/src/access/notes";
import { addOnboardingTask, startOnboarding } from "@/src/access/onboarding";
import { countLateTasksForMenu } from "@/src/access/onboarding-staff";
import { addReceiptFile, saveReceipt } from "@/src/access/receipts-add";
import { getFinanceHandIn, handIn, sendBack } from "@/src/access/receipts-hand-in";
import { addAccount, addChartYear } from "@/src/access/receipts-setup";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { STARTER_TEMPLATE_ID } from "@/src/hiring/onboarding-template-model";
import { onboarding, onboardingTask } from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { saveRoleTeam } from "@/src/access/role-team";
import { savePortalLink, savePortalNotice } from "@/src/access/portal";
import Home from "@/app/(staff)/(home)/page";
import TodayPage from "@/app/(staff)/today/page";
import { actorFor, addCandidateOk, addUser, auditEvents, giveReceiptsTo, openRole, resetDatabase, setFinance, signIn } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
/** A read a test holds back, to see what of Home arrives without it. */
const held = vi.hoisted(() => ({ portal: null as Promise<void> | null, today: null as Promise<void> | null }));
vi.mock("@/src/access/portal", async (original) => {
  const real = await original<typeof import("@/src/access/portal")>();
  return { ...real, readPortal: async (...args: Parameters<typeof real.readPortal>) => (await held.portal, real.readPortal(...args)) };
});
vi.mock("@/src/access/today", async (original) => {
  const real = await original<typeof import("@/src/access/today")>();
  return { ...real, getToday: async (...args: Parameters<typeof real.getToday>) => (await held.today, real.getToday(...args)) };
});
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

let admin: UserActor, hm: UserActor, interviewer: UserActor, sam: UserActor;
let roleId: string;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
  interviewer = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  // "Getting started" is put away, as for anyone who has been here a while; a test below shows it.
  for (const who of [admin, hm, interviewer, sam]) await saveProgress(who, "card");
  roleId = (await openRole(admin, "Worship Director")).id;
});

async function html(page: () => Promise<React.ReactNode>): Promise<string> {
  const stream = await renderToReadableStream(await page());
  await stream.allReady;
  // Server rendering splits adjacent text with empty comments.
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

async function as(email: string, page: () => Promise<React.ReactNode> = Home) {
  request.cookie = await signIn(email);
  return html(page);
}

const listed = async () => (await auditEvents()).filter((e) => e.action === "today.listed");
const count = (text: string, what: string) => text.split(what).length - 1;
const NOTHING = "Nothing needs you right now.";
const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

/** A hire whose only tasks are these, each long past due, one for each person named. */
async function lateHire(...owners: UserActor[]) {
  const id = await addCandidateOk(admin, roleId, { name: "Nell Newhire", email: "nell@example.org" });
  unwrap(await recordHire(admin, id, { reason: "Vote", startDate: HIRE_START }));
  unwrap(await startOnboarding(admin, id, { templateId: STARTER_TEMPLATE_ID }));
  await getDb().delete(onboardingTask);
  for (const [n, owner] of owners.entries()) unwrap(await addOnboardingTask(admin, id, { title: `Task ${n + 1}`, dueDate: "2026-01-05", assigneeKind: "user", assigneeUserId: owner.userId }));
  await getDb().update(onboarding).set({ startDate: HIRE_START });
  return id;
}

const person = async (email: string, name: string, onboardingLevel: "off" | "view" | "manage") => actorFor(await addUser({ email, name, appRole: "staff", onboardingLevel }));

describe("Home", () => {
  it("shows a manager the counts and new applicants, from one Today read", async () => {
    await addCandidateOk(admin, roleId, { name: "Nia New", email: "nia@example.com" });
    const home = await as("hm@example.org");
    expect(home).toMatch(/Good (morning|afternoon|evening), Taylor/);
    // Story 19.26: no tiles for the modules, and no count of open roles.
    expect(home).not.toContain("home-tile");
    expect(home).not.toContain("open role");
    expect(home).not.toContain(NOTHING);
    expect(home).toContain("Needs you today");
    expect(home).toContain("1 new applicant for Worship Director");
    expect(home).not.toContain("See all in Hiring");
    expect(await listed()).toHaveLength(1);
  });

  it("gives an interviewer the empty line, and no section until something waits", async () => {
    const sam = await addCandidateOk(admin, roleId, { name: "Sam Rivera", email: "sam@example.com" });
    const quiet = await as("ivy@example.org");
    expect(count(quiet, NOTHING)).toBe(1);
    expect(quiet).not.toContain("Needs you today");
    expect(quiet).not.toContain("new applicant");

    expect(await writeNote(admin, sam, { body: "What do you think, @Ivy Interviewer?", mentions: [interviewer.userId] })).toMatchObject({ ok: true });
    const waiting = await as("ivy@example.org");
    expect(waiting).toContain("Needs you today");
    expect(waiting).toContain("Ada Admin mentioned you about Sam Rivera");
    expect(waiting).toContain("Hiring · Worship Director");
    expect(waiting).not.toContain(NOTHING);
  });

  it("shows five rows at most, then the link to Hiring", async () => {
    for (let n = 1; n <= 6; n++) {
      const role = await openRole(admin, `Role ${n}`);
      await addCandidateOk(admin, role.id, { name: `Person ${n}`, email: `p${n}@example.com` });
    }
    const home = await as("hm@example.org");
    expect(count(home, 'data-testid="today-new"')).toBe(5);
    expect(home).toContain("See all in Hiring");
    expect(home).toContain('href="/today"');
  });

  it("never counts a limited role for someone outside it", async () => {
    await addCandidateOk(admin, roleId, { name: "Lim Hidden", email: "lim@example.com" });
    expect(await saveRoleTeam(admin, roleId, { leadId: admin.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });
    const home = await as("hm@example.org");
    expect(count(home, NOTHING)).toBe(1);
    expect(home).not.toContain("new applicant");
    expect(home).not.toContain("Worship Director");
  });

  it("gives Staff the greeting only and reads nothing of hiring", async () => {
    await addCandidateOk(admin, roleId, { name: "Nia New", email: "nia@example.com" });
    const home = await as("sam@example.org");
    expect(home).toContain("Nothing needs you right now.");
    expect(home).not.toMatch(/hiring|candidate|interview|applicant/i);
    expect(await listed()).toEqual([]);
  });

  it("shows everyone the notice and links, each section only when it has something", async () => {
    await savePortalLink(admin, null, { place: "guide", name: "Promotion guide", line: "What gets promoted", url: "https://example.org/guide", icon: "book" });
    let home = await as("sam@example.org");
    expect(home).toContain("Guides and files");
    expect(home).toContain("Promotion guide");
    expect(home).toContain('href="https://example.org/guide" target="_blank" rel="noopener noreferrer"');
    expect(home).toContain("(opens in a new tab)");
    expect(home).not.toContain("Everyday tools");
    expect(home).not.toContain('data-testid="home-buttons"');
    expect(count(home, NOTHING)).toBe(1);

    await savePortalNotice(admin, { title: "Office closed Monday", line: "Back Tuesday.", lastDay: "" });
    await savePortalLink(admin, null, { place: "button", name: "Receipts", line: "Add a receipt", url: "https://example.org/receipts", icon: "receipt" });
    await savePortalLink(admin, null, { place: "tool", name: "Calendar", line: "", url: "https://example.org/cal", icon: "calendar" });
    home = await as("sam@example.org");
    for (const text of ["Office closed Monday", "Back Tuesday.", "Receipts", "Everyday tools", "Calendar"]) expect(home).toContain(text);
    expect(home).not.toMatch(/hiring|candidate|interview|applicant/i);
    expect(await listed()).toEqual([]);

    const manager = await as("hm@example.org");
    expect(manager).toContain('data-testid="home-buttons"');
    expect(manager).toContain("Receipts");
    expect(await listed()).toHaveLength(1);
  });

  it("leaves Today, unchanged, at /today", async () => {
    await addCandidateOk(admin, roleId, { name: "Nia New", email: "nia@example.com" });
    const today = await as("hm@example.org", TodayPage);
    expect(today).toContain('data-testid="today"');
    expect(today).toContain("When you have time");
    expect(today).toContain("Your roles");
  });

  it("sends the greeting before any read, and then fills the page from the top down", async () => {
    await savePortalLink(admin, null, { place: "guide", name: "Promotion guide", line: "", url: "https://example.org/guide", icon: "book" });
    await savePortalLink(admin, null, { place: "button", name: "Sunday plan", line: "", url: "https://example.org/plan", icon: "link" });
    request.cookie = await signIn("hm@example.org");
    let portal!: () => void;
    let today!: () => void;
    held.portal = new Promise((resolve) => (portal = resolve));
    held.today = new Promise((resolve) => (today = resolve));
    try {
      const stream = await renderToReadableStream(await Home());
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let sent = "";
      const until = async (marker: string) => {
        while (!sent.includes(marker)) {
          const { done, value } = await reader.read();
          if (done) throw new Error(`never sent: ${marker}`);
          sent += decoder.decode(value, { stream: true });
        }
      };
      await until("today-greeting");
      expect(sent).not.toContain('data-testid="home-buttons"');
      portal();
      await until('data-testid="home-buttons"');
      // The links wait for what is above them, so they never move.
      expect(sent).not.toContain("Promotion guide");
      today();
      await until("Promotion guide");
      await reader.cancel();
    } finally {
      held.portal = held.today = null;
    }
  });

  // Story 19.26: what the Onboarding tile said about late tasks is a row.
  it("tells those who manage onboarding how many tasks are late, and nobody else", async () => {
    const max = await person("max@example.org", "Max Manager", "manage");
    const vic = await person("vic@example.org", "Vic Viewer", "view");
    const owen = await person("owen@example.org", "Owen Owner", "off");
    for (const who of [max, vic, owen]) await saveProgress(who, "card");
    await lateHire(owen);

    for (const email of ["admin@example.org", "max@example.org"]) {
      const home = await as(email);
      expect(count(home, 'data-testid="home-late"')).toBe(1);
      expect(home).toContain("1 onboarding task is late");
      expect(home).toContain('href="/onboarding"');
      expect(home).toContain("Needs you today");
      expect(home).not.toContain(NOTHING);
    }
    expect(await countLateTasksForMenu(admin)).toBe(1);
    expect(await countLateTasksForMenu(max)).toBe(1);
    for (const email of ["vic@example.org", "sam@example.org"]) {
      const home = await as(email);
      expect(home).not.toContain('data-testid="home-late"');
      expect(home).not.toMatch(/onboarding tasks? (is|are) late/);
      expect(count(home, NOTHING)).toBe(1);
    }
    expect(await countLateTasksForMenu(vic)).toBe(0);
    // Its owner has it in their own list.
    expect(await as("owen@example.org")).not.toContain('data-testid="home-late"');
    // The count, not the New hires list: Home records no read of it.
    expect((await auditEvents()).map((e) => e.action)).not.toContain("onboarding.list_viewed");
  });

  it("says the menu's number, whoever the late tasks are for", async () => {
    const max = await person("max@example.org", "Max Manager", "manage");
    const owen = await person("owen@example.org", "Owen Owner", "off");
    await saveProgress(max, "card");
    await lateHire(admin, max, owen);

    const forAdmin = await as("admin@example.org");
    expect(forAdmin).toContain("An onboarding task for Nell Newhire is due");
    expect(forAdmin).toContain("3 onboarding tasks are late");
    const forMax = await as("max@example.org");
    expect(forMax).toContain('data-testid="home-my-tasks"');
    expect(forMax).toContain("3 onboarding tasks are late");
    expect(await countLateTasksForMenu(admin)).toBe(3);
    expect(await countLateTasksForMenu(max)).toBe(3);
  });

  it("says once that nothing needs someone who has only their own receipts", async () => {
    await giveReceiptsTo("everyone");
    const home = await as("sam@example.org");
    expect(count(home, NOTHING)).toBe(1);
    expect(home).not.toContain("home-tile");
    expect(home).not.toContain("Needs you today");
  });

  it("does not say it while Getting started shows", async () => {
    await clearProgress(sam);
    const home = await as("sam@example.org");
    expect(home).toContain('data-testid="getting-started"');
    expect(home).not.toContain(NOTHING);
  });

  it("does not say it when the receipts card says something needs checking", async () => {
    await giveReceiptsTo("everyone");
    await getDb().execute(sql`insert into receipt (id, owner_id, state, draft, paid_by) values (${randomUUID()}, ${sam.userId}, 'to_hand_in', true, 'own')`);
    const home = await as("sam@example.org");
    expect(home).toContain("Needs checking");
    expect(home).not.toContain(NOTHING);
  });

  it("says it above latest receipts and spending, but not beside a receipt that was sent back", async () => {
    await giveReceiptsTo("everyone");
    setFileStoreForTests(memoryFileStore());
    try {
      const fin = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
      await setFinance(fin.id, true);
      const finance = actorFor({ ...fin, financeAccess: true });
      unwrap(await addChartYear(admin, { year: 2026, copyFrom: null }));
      const accountId = unwrap(await addAccount(admin, { year: 2026, number: "5120", name: "Office supplies", group: "" })).accountId;
      const id = randomUUID();
      unwrap(await addReceiptFile(sam, { receiptId: id, fileId: randomUUID(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
      unwrap(await saveReceipt(sam, id, { vendor: "Paper Lantern Supply", date: "2026-12-08", total: "42.10", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "church_card", splits: [{ accountId, amount: "" }], suggestedAccountId: null }));

      const saved = await as("sam@example.org");
      expect(saved).toContain("Latest receipts");
      expect(count(saved, NOTHING)).toBe(1);

      const handed = unwrap(await handIn(sam, { receiptIds: [id], tripIds: [], totalCents: 4210 }));
      const item = (await getFinanceHandIn(finance, handed.handInId))!.content.receipts[0]!.itemId;
      unwrap(await sendBack(finance, handed.handInId, item, "Which supplies?"));
      const back = await as("sam@example.org");
      expect(back).toContain("A receipt was sent back");
      expect(back).not.toContain(NOTHING);
    } finally {
      setFileStoreForTests(null);
    }
  });
});

/** A real, tiny JPEG (8 by 8, grey). */
const JPEG = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);
