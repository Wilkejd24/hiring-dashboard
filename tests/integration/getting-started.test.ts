// Story 19.10: "Getting started": who gets which steps, and that everyone keeps only their own progress. Every person is made up.
import { renderToReadableStream } from "react-dom/server.edge";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/(staff)/(home)/page";
import ReceiptsPage from "@/app/(staff)/receipts/(mine)/page";
import PracticePage from "@/app/(staff)/receipts/practice/[step]/page";
import { cardFor, nextStep, offers, STEPS, stepsFor } from "@/app/(staff)/getting-started/steps";
import { modulesFor } from "@/app/(staff)/modules";
import type { UserActor } from "@/src/access";
import { readProgress, saveProgress } from "@/src/access/getting-started";
import { stepKeys } from "@/src/core/getting-started-model";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/" }));

let sam: UserActor, riley: UserActor;

beforeEach(async () => {
  await resetDatabase();
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  riley = actorFor(await addUser({ email: "riley@example.org", name: "Riley Harper", appRole: "staff" }));
});

const openReceipts = (to: string) => ownerDb().execute(sql`INSERT INTO receipt_settings (id, open_to) VALUES (1, ${to}) ON CONFLICT (id) DO UPDATE SET open_to = ${to}`);
async function html(page: Promise<React.ReactNode>): Promise<string> {
  const stream = await renderToReadableStream(await page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}
const keys = (who: Parameters<typeof modulesFor>[0], open: Parameters<typeof modulesFor>[1]) => stepsFor(modulesFor(who, open)).map((s) => s.key);

describe("the steps", () => {
  it("has one entry for each key, and each leads to its own page", () => {
    expect(STEPS.map((s) => s.key)).toEqual([...stepKeys]);
    expect(new Set(STEPS.map((s) => s.href)).size).toBe(STEPS.length);
  });

  it("gives each person the steps of what they can use", () => {
    const staff = { appRole: "staff" as const };
    expect(keys(staff, "everyone")).toEqual(["phone", "receipt", "trip", "hand-in"]);
    expect(keys(staff, "nobody")).toEqual(["phone"]);
    expect(keys({ ...staff, financeAccess: true }, "everyone")).toEqual(["phone", "receipt", "trip", "hand-in"]);
  });

  it("offers the next one in order, passes over what is skipped, then says all set once", () => {
    const all = [...STEPS];
    expect(nextStep(all, {})?.key).toBe("phone");
    expect(nextStep(all, { phone: "skipped" })?.key).toBe("receipt");
    expect(nextStep(all, {}, "receipt")?.key).toBe("trip");
    expect(nextStep(all, { trip: "done" }, "hand-in")?.key).toBe("phone");
    const done = { phone: "skipped", receipt: "done", trip: "done", "hand-in": "done" } as const;
    expect(cardFor(all, done)).toBe("all-set");
    expect(cardFor(all, { ...done, "all-set": "done" })).toBeNull();
    expect(cardFor(all, { card: "done" })).toBeNull();
  });

  it("offers a module until it is answered or one of its steps was done", () => {
    expect(offers("receipts", {})).toBe(true);
    expect(offers("receipts", { phone: "done" })).toBe(true);
    expect(offers("receipts", { receipt: "done" })).toBe(false);
    expect(offers("receipts", { "offer:receipts": "done" })).toBe(false);
  });
});

describe("progress", () => {
  it("is each person's own, one row a step, and records no event", async () => {
    expect(await saveProgress(sam, "receipt")).toBe(true);
    expect(await saveProgress(sam, "receipt")).toBe(true);
    expect(await saveProgress(sam, "card")).toBe(true);
    expect(await readProgress(sam)).toEqual({ receipt: "done", card: "done" });
    expect(await readProgress(riley)).toEqual({});
    expect((await ownerDb().execute(sql`SELECT count(*)::int AS n FROM getting_started`)).rows[0]).toEqual({ n: 2 });
    expect(await auditEvents()).toEqual([]);
  });

  it("turns skipped into done and never back, and refuses what is not an item", async () => {
    await saveProgress(sam, "phone", "skipped");
    expect(await readProgress(sam)).toEqual({ phone: "skipped" });
    await saveProgress(sam, "phone");
    await saveProgress(sam, "phone", "skipped");
    expect(await readProgress(sam)).toEqual({ phone: "done" });
    expect(await saveProgress(sam, "salary")).toBe(false);
    await expect(ownerDb().execute(sql`UPDATE getting_started SET state = 'other'`)).rejects.toThrow();
  });
});

describe("the pages", () => {
  it("shows the card on Home until it is hidden", async () => {
    request.cookie = await signIn("sam@example.org");
    const before = await html(Home());
    expect(before).toContain("Put the portal on your phone");
    expect(before).not.toContain("Log a trip");
    await saveProgress(sam, "card");
    expect(await html(Home())).not.toContain('data-testid="getting-started"');
  });

  it("offers Receipts the first time it is opened, and not again once answered", async () => {
    await openReceipts("everyone");
    request.cookie = await signIn("sam@example.org");
    expect(await html(ReceiptsPage())).toContain("New to Receipts?");
    await saveProgress(sam, "offer:receipts");
    expect(await html(ReceiptsPage())).not.toContain("New to Receipts?");
  });

  it("has no practice for someone Receipts is closed to, nor for a step that does not exist", async () => {
    request.cookie = await signIn("sam@example.org");
    await expect(PracticePage({ params: Promise.resolve({ step: "receipt" }) })).rejects.toThrow(/404|NOT_FOUND/i);
    await openReceipts("everyone");
    await expect(PracticePage({ params: Promise.resolve({ step: "phone" }) })).rejects.toThrow(/404|NOT_FOUND/i);
    await expect(PracticePage({ params: Promise.resolve({ step: "receipt" }) })).resolves.toBeTruthy();
  });
});
