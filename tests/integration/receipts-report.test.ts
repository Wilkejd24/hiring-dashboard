// Create PDF, where reports go and the parts.

import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { GET as myExport } from "@/app/(staff)/receipts/export/route";
import type { UserActor } from "@/data/access";
import { saveReceipt } from "@/data/access/receipts-add";
import { getHandInSummary, handIn, takeBack } from "@/data/access/receipts-hand-in";
import { EMAIL_WORDS, emailMileage, emailReceipts, getReportEmails, handInMileage, setMyReportEmails } from "@/data/access/receipts-report";
import { getChurchReportEmails, setChurchReportEmails } from "@/data/access/receipts-setup";
import { base64Within } from "@/data/receipts/packet";
import { periodHolding, periodLabel } from "@/data/receipts/periods";
import { parseReportEmails, sendsTo } from "@/data/receipts/report-emails";
import { receipt, receiptFile } from "@/data/receipts/schema";
import { auditEvents, nonIdDetails, ownerDb, setFinance } from "./helpers";
import {
  type Answer,
  sent,
  OFFICE,
  admin,
  sam,
  lee,
  finId,
  unwrap,
  login,
  refusal,
  receiptOf,
  tripOf,
  two,
  states,
  handIns,
  pagesOf,
  DECEMBER_RANGE,
  setUpFile,
} from "./receipts-report-setup";

/** Runs once between a press's two reads: whether it was made before, and what there is to send. */
const between = vi.hoisted(() => ({ run: null as (() => Promise<unknown>) | null }));

vi.mock("@/data/receipts/hand-in", async (original) => {
  const real = await original<typeof import("@/data/receipts/hand-in")>();
  const toHandIn: typeof real.toHandIn = async (...args) => {
    const run = between.run;
    between.run = null;
    await run?.();
    return real.toHandIn(...args);
  };
  return { ...real, toHandIn };
});

/** As Resend: the same key with the same message answers again without sending; with another message it is refused. */
const service = vi.hoisted(() => ({
  sent: [] as unknown[],
  keys: new Map<string, string>(),
  /** Runs once, when the email has been taken. */
  onTaken: null as (() => Promise<void>) | null,
  /** The next answers instead of the usual. "lost" takes the email and never answers. */
  next: [] as (Answer | "lost")[],
}));

vi.mock("resend", () => ({
  Resend: class {
    async post(path: string, _entity: unknown, options: { idempotencyKey: string; body: Uint8Array }): Promise<Answer> {
      if (path !== "/emails") throw new Error(path);
      const next = service.next.shift();
      if (next && next !== "lost") return next;
      const body = new TextDecoder("utf-8", { fatal: true }).decode(options.body);
      const before = service.keys.get(options.idempotencyKey);
      if (before !== undefined && before !== body) return { data: null, error: { name: "invalid_idempotent_request", message: "used", statusCode: 409 } };
      if (before === undefined) {
        service.keys.set(options.idempotencyKey, body);
        service.sent.push(JSON.parse(body));
      }
      const run = service.onTaken;
      service.onTaken = null;
      await run?.();
      return next === "lost" ? { data: null, error: { name: "application_error", message: "timed out", statusCode: null } } : { data: { id: "re_1" }, error: null };
    }
  },
}));

setUpFile(service);

describe("Create PDF", () => {
  it("hands in what is ticked, one with no account too, and its PDF is made from that hand-in", async () => {
    const { ids } = await two();
    const later = await receiptOf(sam, { vendor: "Hillside Books", total: "5.00" });
    const done = unwrap(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 }));
    expect(await states([...ids, later])).toEqual(["handed_in", "handed_in", "to_hand_in"]);
    const cookie = await login("sam@example.org");
    const open = await myExport(new Request(`http://localhost/receipts/export?kind=pdf&handIn=${done.handInId}`, { headers: { cookie } }));
    expect(open.headers.get("Content-Disposition")).toMatch(/^inline/);
    // The summary and a page for each of the two.
    expect(await pagesOf(new Uint8Array(await open.arrayBuffer()))).toBe(3);
    unwrap(await takeBack(sam, done.handInId));
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("hands in nothing when something changed after the page loaded, or still needs checking", async () => {
    const { ids } = await two();
    unwrap(await saveReceipt(sam, ids[0]!, { vendor: "Paper Lantern Supply", date: "2026-12-08", total: "50.00", tax: "", tip: "", paymentMethod: "", cardLast4: "", purpose: "", paidBy: "church_card", splits: [], suggestedAccountId: null }));
    expect((await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 })).ok).toBe(false);
    await ownerDb().update(receipt).set({ draft: true }).where(eq(receipt.id, ids[0]!));
    expect((await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6800 })).ok).toBe(false);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("all of the receipts can be asked for without the trips", async () => {
    await two();
    await tripOf(sam);
    const cookie = await login("sam@example.org");
    const csv = await (await myExport(new Request("http://localhost/receipts/export?kind=csv&all=receipts", { headers: { cookie } }))).text();
    expect(csv).toContain("Paper Lantern Supply");
    expect(csv).not.toContain("Hospital visit");
    expect(await handIns()).toHaveLength(0);
  });

  it("needs an account as before while Finance is in use, and nothing is emailed", async () => {
    const { ids, press } = await two();
    const trip = await tripOf(sam);
    await setFinance(finId, true);
    expect(refusal(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010 }))).toMatch(/isn't ready/);
    expect(refusal(await emailReceipts(sam, press))).toMatch(/Finance is in use/);
    expect(refusal(await handInMileage(sam, { from: "", to: "", tripIds: [trip], totalCents: 1498 }))).toMatch(/Finance is in use/);
    expect(refusal(await emailMileage(sam, { key: uuidv7(), from: "", to: "", tripIds: [trip], totalCents: 1498 }))).toMatch(/Finance is in use/);
    unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [trip], totalCents: 5708 }));
    expect(sent()).toHaveLength(0);
  });

  it("a page left open when Finance comes into use hands in nothing, and Finance's PDF keeps its title", async () => {
    const { ids } = await two();
    const titleOf = async (handInId: string) => {
      const cookie = await login("sam@example.org");
      const res = await myExport(new Request(`http://localhost/receipts/export?kind=pdf&handIn=${handInId}`, { headers: { cookie } }));
      return (await PDFDocument.load(new Uint8Array(await res.arrayBuffer()), { updateMetadata: false })).getTitle();
    };
    const done = unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210, asBefore: true }));
    expect(await titleOf(done.handInId)).toBe("Receipts");
    unwrap(await takeBack(sam, done.handInId));
    await setFinance(finId, true);
    expect(refusal(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210, asBefore: true }))).toMatch(/Finance is in use/);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
    expect(await titleOf(unwrap(await handIn(sam, { receiptIds: [ids[0]!], tripIds: [], totalCents: 4210 })).handInId)).toBe("Receipts and mileage");
  });

  it("says how many have a picture the PDF can't show", async () => {
    const { ids } = await two();
    await ownerDb().update(receiptFile).set({ mediaType: "image/heic", readableKey: null }).where(eq(receiptFile.receiptId, ids[0]!));
    expect(unwrap(await handIn(sam, { receiptIds: ids, tripIds: [], totalCents: 6010, asBefore: true }))).toMatchObject({ count: 2, unprinted: 1 });
  });

  it("counts the receipts' and the trips' money apart", async () => {
    await two();
    await tripOf(sam);
    expect(await getHandInSummary(sam)).toMatchObject({ count: 3, receipts: 2, cents: 7508, receiptCents: 6010, tripCents: 1498 });
  });
});

describe("where reports go", () => {
  it("is the church's until one chooses one's own, and follows the church's when it changes", async () => {
    const { press } = await two();
    const to = async (actor: UserActor) => sendsTo((await getReportEmails(actor))!);
    unwrap(await setMyReportEmails(lee, "Lee@Example.org; b@example.org"));
    unwrap(await setChurchReportEmails(admin, "new@example.org, second@example.org"));
    expect(await to(sam)).toEqual(["new@example.org", "second@example.org"]);
    expect(await to(lee)).toEqual(["lee@example.org", "b@example.org"]);
    unwrap(await emailReceipts(sam, press));
    expect(sent()[0]!.to).toEqual(["new@example.org", "second@example.org"]);
    // Clearing one's own goes back to the church's.
    unwrap(await setMyReportEmails(lee, " "));
    expect(await to(lee)).toEqual(["new@example.org", "second@example.org"]);
    expect(nonIdDetails(Object.assign({}, ...(await auditEvents()).filter((e) => /report_emails_set/.test(e.action)).map((e) => e.details)), new Set())).toEqual([]);
  });

  it("with none set, nothing is sent or marked", async () => {
    unwrap(await setChurchReportEmails(admin, ""));
    expect(await getChurchReportEmails(admin)).toEqual([]);
    const { ids, press } = await two();
    expect(refusal(await emailReceipts(sam, press))).toBe(EMAIL_WORDS.noAddress);
    expect(await states(ids)).toEqual(["to_hand_in", "to_hand_in"]);
  });

  it("one's own address there gets no second copy", async () => {
    unwrap(await setMyReportEmails(sam, `${OFFICE} sam@example.org`));
    const { press } = await two();
    unwrap(await emailReceipts(sam, press));
    expect(sent()[0]!.to).toEqual([OFFICE, "sam@example.org"]);
    expect(sent()[0]).not.toHaveProperty("cc");
  });

  it("takes up to five, typed with commas, semicolons or spaces; only an admin or finance sets the church's", async () => {
    expect(parseReportEmails("A@example.org, a@example.org;b@example.org\nc@example.org")).toEqual({ list: ["a@example.org", "b@example.org", "c@example.org"] });
    expect(refusal(await setMyReportEmails(sam, "office"))).toBe("“office” doesn’t look like an email address.");
    expect(refusal(await setChurchReportEmails(admin, [1, 2, 3, 4, 5, 6].map((n) => `p${n}@example.org`).join()))).toBe("Up to 5 addresses.");
    expect((await setChurchReportEmails(sam, "sam@example.org")).ok).toBe(false);
    expect(await getChurchReportEmails(admin)).toEqual([OFFICE]);
  });
});

describe("the parts", () => {
  it("base64Within is the file as base64 however it arrives, or null past the limit", async () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256);
    for (const size of [1, 2, 3, 4, 5, 7, 100, 1000]) {
      const stream = () => new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
      expect((await base64Within(stream(), 1000))!.join(""), String(size)).toBe(Buffer.from(bytes).toString("base64"));
      expect(await base64Within(stream(), 999)).toBeNull();
    }
  });

  it("the bar opens the report on a period that holds everything to hand in", () => {
    const shown = { period: "this_month" as const, custom: DECEMBER_RANGE };
    expect(periodHolding(["2026-12-02"], "2026-12-24", shown)).toEqual(shown);
    expect(periodHolding(["2026-11-02"], "2026-12-24", shown)).toMatchObject({ period: "last_month" });
    expect(periodHolding(["2026-12-02", "2026-10-09"], "2026-12-24", shown)).toEqual({ period: "custom", custom: { from: "2026-10-09", to: "2026-12-02" } });
    expect(periodLabel({ from: "", to: "" })).toBe("All dates");
  });
});
