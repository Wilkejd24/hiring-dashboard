// Story 19.8: the numbers in the menu. Every person, shop, place and amount is made up.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { sendRequest } from "@/data/access/communications-requests";
import { blankAnswers } from "@/data/communications/request";
import { writeNote } from "@/data/access/notes";
import { recordHire } from "@/data/access/moves";
import { addOnboardingTask, startOnboarding } from "@/data/access/onboarding";
import { countLateTasksForMenu, listNewHires } from "@/data/access/onboarding-staff";
import { countSentBackForMenu, countWaitingForMenu, getFinance, getHandInSummary, handIn, sendBack } from "@/data/access/receipts-hand-in";
import { addTrip } from "@/data/access/receipts-mileage";
import { saveMileageRate } from "@/data/access/receipts-setup";
import { countTodayForMenu, getToday } from "@/data/access/today";
import { needsYouTotal } from "@/data/hiring/needs-you-total";
import { STARTER_TEMPLATE_ID } from "@/data/hiring/onboarding-template-model";
import { onboarding } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { GET } from "@/app/api/menu-counts/route";
import { countLabel, countOf, countText } from "@/components/menu/menu-count";
import { menuReading, STALE_AFTER_MS } from "@/components/menu/menu-reading";
import { actorFor, addCandidateOk, addUser, auditEvents, giveCommunicationsTo, giveReceiptsTo, openRole, resetDatabase, setFinance, signIn } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

let admin: UserActor, hm: UserActor, ivy: UserActor, sam: UserActor, fin: UserActor;
let roleId: string;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
  ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  const money = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
  await setFinance(money.id, true);
  fin = actorFor({ ...money, financeAccess: true });
  roleId = (await openRole(admin, "Worship Director")).id;
});

async function ask(email: string) {
  request.cookie = await signIn(email);
  const response = await GET();
  return (await response.json()) as Record<string, number>;
}

/** What has been logged from this moment on. */
async function logged(run: () => Promise<unknown>) {
  const before = (await auditEvents()).length;
  await run();
  return (await auditEvents()).slice(before);
}

async function tripSentBack() {
  await giveReceiptsTo("everyone");
  unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2026-01-01", to: "" }));
  const trip = unwrap(await addTrip(sam, { date: "2026-12-03", miles: "10.7", roundTrip: true, purpose: "Hospital visit", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: { label: "Maple Diner", lat: 39.8, lon: -89.6 } })).id;
  unwrap(await handIn(sam, { receiptIds: [], tripIds: [trip], totalCents: 1498 }));
  return trip;
}

async function lateHire() {
  const id = await addCandidateOk(admin, roleId, { name: "Nell Newhire", email: "nell@example.org" });
  unwrap(await recordHire(admin, id, { reason: "Vote", startDate: HIRE_START }));
  unwrap(await startOnboarding(admin, id, { templateId: STARTER_TEMPLATE_ID }));
  unwrap(await addOnboardingTask(admin, id, { title: "Hand over the keys", dueDate: "2026-01-05", assigneeKind: "hiring_manager" }));
  await getDb().update(onboarding).set({ startDate: HIRE_START });
  return id;
}

describe("the numbers agree with their lists", () => {
  it("Today is what Home's Needs you today counts", async () => {
    await addCandidateOk(admin, roleId, { name: "Nia New", email: "nia@example.com" });
    const other = await addCandidateOk(admin, roleId, { name: "Sol Rivera", email: "sol@example.com" });
    unwrap(await writeNote(admin, other, { body: "What do you think, @Ivy Interviewer?", mentions: [ivy.userId] }));
    for (const who of [hm, ivy, admin]) expect(await countTodayForMenu(who)).toBe(needsYouTotal(await getToday(who)));
    expect(await countTodayForMenu(ivy)).toBe(1);
  });

  it("New hires is the list's late tasks, for those who manage onboarding", async () => {
    await lateHire();
    const { late } = await listNewHires(hm);
    expect(late).toBeGreaterThan(0);
    expect(await countLateTasksForMenu(hm)).toBe(late);
    expect(await countLateTasksForMenu(ivy)).toBe(0);
  });

  it("Mileage, My receipts and Finance follow what is sent back and waiting", async () => {
    await tripSentBack();
    expect(await countWaitingForMenu(fin)).toBe(1);
    expect((await getFinance(fin))!.waiting).toHaveLength(1);
    const [held] = (await getFinance(fin))!.waiting;
    unwrap(await sendBack(fin, held!.id, held!.content.trips[0]!.itemId, "Which hospital?"));
    expect((await getHandInSummary(sam))!.sentBack.map((s) => s.kind)).toEqual(["trip"]);
    expect(await countSentBackForMenu(sam, "trip")).toBe(1);
    expect(await countSentBackForMenu(sam, "receipt")).toBe(0);
    // Its only thing went back, so the hand-in is no longer listed or counted.
    expect((await getFinance(fin))!.waiting).toHaveLength(0);
    expect(await countWaitingForMenu(fin)).toBe(0);
    expect(await ask("sam@example.org")).toEqual({ mileage: 1 });
  });
});

describe("the access log", () => {
  it("gets no line for a count, however many numbers the menu shows", async () => {
    await tripSentBack();
    await lateHire();
    request.cookie = await signIn("admin@example.org");
    expect(await logged(async () => expect((await GET()).status).toBe(200))).toEqual([]);
    request.cookie = await signIn("fin@example.org");
    let found: unknown;
    expect(await logged(async () => (found = await (await GET()).json()))).toEqual([]);
    expect(found).toEqual({ finance: 1 });
  });

  it("still records a count that is refused", async () => {
    const events = await logged(async () => {
      await expect(countWaitingForMenu(sam)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(countTodayForMenu(sam)).rejects.toBeInstanceOf(AccessRefusedError);
      // Demoted since the request began.
      await expect(countLateTasksForMenu({ ...sam, appRole: "admin" })).rejects.toBeInstanceOf(AccessRefusedError);
    });
    expect(events.map((e) => [e.action, e.outcome])).toEqual([
      ["receipt_hand_in.menu_counted", "refused"],
      ["today.menu_counted", "refused"],
      ["onboarding.menu_counted", "refused"],
    ]);
  });

  it("can be skipped by nothing outside data/access", () => {
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (/\.tsx?$/.test(name) && readFileSync(file, "utf8").includes("withCountAccess")) users.push(file);
      }
    };
    for (const dir of ["app", "components", "data"]) walk(dir);
    expect(users.filter((f) => !f.startsWith(path.join("data", "access")))).toEqual([]);
  });
});

describe("who gets what", () => {
  it("asks nothing for a closed module, and signed out gets nothing", async () => {
    await tripSentBack();
    await giveReceiptsTo("nobody");
    for (const email of ["sam@example.org", "fin@example.org"]) {
      request.cookie = await signIn(email);
      let found: unknown;
      expect(await logged(async () => (found = await (await GET()).json()))).toEqual([]);
      expect(found).toEqual({});
    }
    request.cookie = `x=${uuidv7()}`;
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("Requests", () => {
  it("counts whose turn it is, writes no line, and adds nothing while closed", async () => {
    await giveCommunicationsTo("everyone");
    unwrap(await sendRequest(sam, { answers: { ...blankAnswers(), needs: ["tell"], time: "5:00 PM", place: "Parking lot", text: { why: "Free candy", action: "Bring a friend" } }, what: "Fall party", audience: "Families", when: "date", date: HIRE_START, note: "", askedBy: "" }));
    request.cookie = await signIn("admin@example.org");
    let found: unknown;
    expect(await logged(async () => (found = await (await GET()).json()))).toEqual([]);
    // Whoever answers finds it on Requests; the asker has nothing to read yet.
    expect(found).toMatchObject({ "my-requests": 1 });

    await giveCommunicationsTo("admins");
    request.cookie = await signIn("sam@example.org");
    expect(await logged(async () => (found = await (await GET()).json()))).toEqual([]);
    expect(found).toEqual({});
  });
});

describe("a page that has Today's number already", () => {
  it("leaves it out of the menu's read, and nothing else", async () => {
    await lateHire();
    request.cookie = await signIn("admin@example.org");
    const whole = (await (await GET()).json()) as Record<string, number>;
    const rest = (await (await GET(new Request("http://localhost/api/menu-counts?have=today"))).json()) as Record<string, number>;
    const { today, ...others } = whole;
    expect(today).toBeGreaterThan(0);
    expect(rest).toEqual(others);
  });
});

describe("when the menu reads", () => {
  /** A read that ends when told to. */
  function held() {
    let time = 1_000_000;
    const ends: (() => void)[] = [];
    let reads = 0;
    const reading = menuReading(
      () => new Promise<void>((done) => (reads++, ends.push(done))),
      () => time,
    );
    const end = async () => {
      ends.shift()!();
      await new Promise((done) => setTimeout(done));
    };
    return { reading, end, reads: () => reads, wait: (ms: number) => (time += ms) };
  }

  it("says which read is the one made as the page loads, and no other", async () => {
    const told: boolean[] = [];
    let time = 1_000_000;
    const reading = menuReading(async (first) => void told.push(first), () => time);
    await reading.first();
    await reading.now();
    time += STALE_AFTER_MS + 1;
    await reading.ifOld();
    expect(told).toEqual([true, false, false]);
  });

  it("is one at a time, and once more for whatever was asked meanwhile", async () => {
    const h = held();
    void h.reading.first();
    void h.reading.now();
    void h.reading.now();
    void h.reading.first();
    expect(h.reads()).toBe(1);
    await h.end();
    expect(h.reads()).toBe(2);
    await h.end();
    expect(h.reads()).toBe(2);
  });

  it("on moving or looking again, only past a minute; after an action, at once", async () => {
    const h = held();
    // Nothing has been read: the first read is left to the idle moment.
    void h.reading.ifOld();
    expect(h.reads()).toBe(0);
    void h.reading.first();
    await h.end();
    h.wait(STALE_AFTER_MS);
    void h.reading.ifOld();
    expect(h.reads()).toBe(1);
    void h.reading.now();
    expect(h.reads()).toBe(2);
    await h.end();
    h.wait(STALE_AFTER_MS + 1);
    void h.reading.ifOld();
    expect(h.reads()).toBe(3);
  });
});

describe("what an entry shows", () => {
  const receiptsEntry = { key: "receipts", href: "/receipts", label: "Receipts", pages: [{ key: "my-receipts", href: "/receipts", label: "My receipts" }, { key: "mileage", href: "/receipts/mileage", label: "Mileage" }] } as const;

  it("sums a module's pages, less those that show their own", () => {
    const item = { ...receiptsEntry, pages: [...receiptsEntry.pages] };
    expect(countOf(item, { "my-receipts": 2, mileage: 1 })).toBe(3);
    expect(countOf(item, { "my-receipts": 2, mileage: 1 }, new Set(["mileage"]))).toBe(2);
    expect(countOf(item.pages[1]!, { mileage: 1 })).toBe(1);
    expect(countOf(item, {})).toBe(0);
  });

  it("stops at 99+, and says it in words", () => {
    expect([countText(2), countText(99), countText(100)]).toEqual(["2", "99", "99+"]);
    expect(countLabel("Requests", 2)).toBe("Requests, 2 waiting");
    expect(countLabel("Requests", 140)).toBe("Requests, more than 99 waiting");
    expect(countLabel("Requests", 0)).toBeUndefined();
  });
});
