// The mileage report.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { GET as mileageReport } from "@/app/(staff)/receipts/mileage/report/route";
import type { UserActor } from "@/data/access";
import { getHandInScreen, handIn, takeBack } from "@/data/access/receipts-hand-in";
import { deleteTrip, getMileage } from "@/data/access/receipts-mileage";
import { emailMileage, getMileageHandIns, getMileageReport, handInMileage } from "@/data/access/receipts-report";
import { saveMileageRate, setChurchReportEmails } from "@/data/access/receipts-setup";
import { summarizeTrips } from "@/data/receipts/mileage";
import { MILEAGE_COLUMNS, mileagePdf, mileageRows } from "@/data/receipts/mileage-report";
import { inRange } from "@/data/receipts/periods";
import { type Answer, sent, OFFICE, admin, sam, lee, unwrap, login, refusal, tripOf, tripState, pagesOf, attached, setUpFile } from "./receipts-report-setup";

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

describe("the mileage report", () => {
  const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
  /** What the page shows for a period, as the browser sends it. */
  async function shown(actor: UserActor, range = DECEMBER) {
    const trips = (await getMileage(actor))!.trips.filter((t) => inRange(t.date, range));
    return { ...range, tripIds: trips.map((t) => t.id), totalCents: summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate }))).cents };
  }
  /** One handed in, one new, one with no rate, and one in another month. */
  async function mixed() {
    unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2025-01-01", to: "2025-06-30" }));
    const old = await tripOf(sam, { purpose: "Camp visit" });
    unwrap(await handIn(sam, { receiptIds: [], tripIds: [old], totalCents: 1498 }));
    return { old, fresh: await tripOf(sam, { date: "2026-12-05" }), unrated: await tripOf(sam, { date: "2025-12-05", purpose: "Conference" }), november: await tripOf(sam, { date: "2026-11-20" }) };
  }
  const WIDE = { from: "2025-12-01", to: "2026-12-31" };

  it("prints every trip of the period and hands in only the new ones with a rate", async () => {
    const t = await mixed();
    const range = { from: "2025-12-01", to: "2026-12-04" };
    // Handed in and unrated only: nothing left to mark, and the report can still be made.
    expect(unwrap(await handInMileage(sam, { ...(await shown(sam, range)), tripIds: (await shown(sam, range)).tripIds }))).toMatchObject({ marked: 1, trips: 3 });
    expect(await tripState(t.november)).toBe("handed_in");
    const done = unwrap(await handInMileage(sam, await shown(sam, WIDE)));
    expect(done).toMatchObject({ marked: 1, trips: 4 });
    expect([await tripState(t.old), await tripState(t.fresh), await tripState(t.unrated)]).toEqual(["handed_in", "handed_in", "to_hand_in"]);
    const report = (await getMileageReport(sam, { ...WIDE, made: done.handInId }))!;
    expect(report.trips.map((x) => x.date)).toEqual(["2025-12-05", "2026-11-20", "2026-12-03", "2026-12-05"]);
    const rows = mileageRows(report);
    expect(MILEAGE_COLUMNS).toHaveLength(rows[0]!.length);
    expect(rows[0]).toEqual(["2025-12-05", "Conference", "Church", "Maple Diner, 10 Oak Avenue", "Yes", { n: 10.7, dp: 2 }, { n: 21.4, dp: 2 }, "no rate", ""]);
    expect(rows[4]).toEqual(["", "TOTAL (rounded once)", "", "", "", "", { n: 85.6, dp: 2 }, "", { n: 44.94, dp: 2 }]);
    expect(rows[5]![1]).toBe("Sam Staff Dec 1, 2025 to Dec 31, 2026");
    // Undo gives back only what this press marked.
    unwrap(await takeBack(sam, done.handInId!));
    expect([await tripState(t.old), await tripState(t.fresh)]).toEqual(["handed_in", "to_hand_in"]);
    // With all but the unrated handed in, there is nothing to mark.
    unwrap(await handInMileage(sam, await shown(sam)));
    expect(unwrap(await handInMileage(sam, await shown(sam, WIDE)))).toEqual({ handInId: null, marked: 0, trips: 4 });
  });

  it("its PDF holds what was marked, not a trip that came after", async () => {
    const first = await tripOf(sam);
    const done = unwrap(await handInMileage(sam, await shown(sam)));
    const later = await tripOf(sam, { date: "2026-12-09" });
    const idsOf = async (made: string | null) => (await getMileageReport(sam, { ...DECEMBER, made }))!.trips.map((t) => (t as unknown as { id: string }).id);
    expect(await idsOf(done.handInId)).toEqual([first]);
    expect(await idsOf(null)).toEqual([first, later]);
    unwrap(await handInMileage(sam, await shown(sam)));
    expect(await idsOf(done.handInId)).toEqual([first]);
    // On its own, an earlier hand-in prints its trips.
    expect((await getMileageReport(sam, { handInId: done.handInId! }))!).toMatchObject({ period: "Dec 3, 2026", trips: [{ date: "2026-12-03" }] });
    expect((await getMileageHandIns(sam)).map((h) => h.content.trips.length)).toEqual([1, 1]);
    expect((await getHandInScreen(sam))!.waiting).toHaveLength(2);
  });

  it("marks nothing when a trip came or went since the page loaded, or for someone else", async () => {
    const id = await tripOf(sam);
    const seen = await shown(sam);
    expect((await handInMileage(lee, seen)).ok).toBe(false);
    expect((await emailMileage(lee, { ...seen, key: uuidv7() })).ok).toBe(false);
    const extra = await tripOf(sam, { date: "2026-12-09" });
    expect(refusal(await handInMileage(sam, seen))).toMatch(/changed since/);
    unwrap(await deleteTrip(sam, extra));
    expect(refusal(await handInMileage(sam, { ...seen, totalCents: 1 }))).toMatch(/changed since/);
    expect(await tripState(id)).toBe("to_hand_in");
    expect(sent()).toHaveLength(0);
  });

  it("emails it as the old app did and hands in its trips, once for one press", async () => {
    const id = await tripOf(sam);
    const press = { ...(await shown(sam)), key: uuidv7() };
    expect(unwrap(await emailMileage(sam, press))).toEqual({ sentTo: [OFFICE], count: 1, marked: 1, handInId: press.key, unmarked: null });
    unwrap(await emailMileage(sam, press));
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ subject: "Mileage report from Sam Staff: Dec 1, 2026 to Dec 31, 2026", cc: ["sam@example.org"] });
    expect(sent()[0]!.text).toContain("sent a mileage report for Dec 1, 2026 to Dec 31, 2026 (1 trip).");
    expect(await pagesOf(attached())).toBe(1);
    expect(await tripState(id)).toBe("handed_in");
  });

  it("the same press again still says how many it held, and names no address", async () => {
    await mixed();
    const press = { ...(await shown(sam, WIDE)), key: uuidv7() };
    const first = unwrap(await emailMileage(sam, press));
    expect(first).toMatchObject({ sentTo: [OFFICE], count: 4 });
    expect(first.marked).toBeLessThan(4);
    unwrap(await setChurchReportEmails(admin, "other@example.org"));
    expect(unwrap(await emailMileage(sam, press))).toEqual({ ...first, sentTo: null });
    expect(sent()).toHaveLength(1);
  });

  it("comes as a PDF, CSV or Excel file, for its owner alone, and a spreadsheet marks nothing", async () => {
    const id = await tripOf(sam);
    const get = async (cookie: string, query: string) => mileageReport(new Request(`http://localhost/receipts/mileage/report?${query}`, { headers: { cookie } }));
    const mine = await login("sam@example.org");
    const csv = await get(mine, "kind=csv&from=2026-12-01&to=2026-12-31");
    expect(csv.headers.get("Content-Disposition")).toMatch(/^attachment; filename="mileage-report-.*\.csv"$/);
    expect(await csv.text()).toContain("Hospital visit");
    expect((await get(mine, "kind=xlsx&from=&to=")).status).toBe(200);
    const pdf = await get(mine, "kind=pdf&from=&to=");
    expect(pdf.headers.get("Content-Disposition")).toMatch(/^inline/);
    expect(await pagesOf(new Uint8Array(await pdf.arrayBuffer()))).toBe(1);
    expect(await tripState(id)).toBe("to_hand_in");
    for (const bad of ["kind=pdf&from=x&to=", "kind=doc&from=&to=", "kind=pdf&from=2020-01-01&to=2020-01-31", "kind=pdf&handIn=nope"]) expect((await get(mine, bad)).status, bad).toBe(404);
    const done = unwrap(await handInMileage(sam, await shown(sam)));
    const theirs = await login("lee@example.org");
    for (const query of ["kind=pdf&from=&to=", `kind=pdf&handIn=${done.handInId}`, `kind=pdf&from=&to=&made=${done.handInId}`]) expect((await get(theirs, query)).status, query).toBe(404);
  });

  it("runs over several pages with long names, and no trips at all", async () => {
    const trip = { date: "2026-12-03", purpose: "A long visit ".repeat(20), from: { label: "Kościół, 1 Oak Avenue", lat: null, lon: null }, to: null, roundTrip: false, miles: 100, totalMiles: 100, rate: 7000 };
    expect(await pagesOf(await mileagePdf({ personName: "Sam Staff", period: "All dates", trips: Array.from({ length: 90 }, () => trip) }))).toBeGreaterThan(2);
    expect(await pagesOf(await mileagePdf({ personName: "", period: "All dates", trips: [] }))).toBe(1);
  });
});
