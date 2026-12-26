// Reading Planning Center and connecting it.

import { describe, expect, it, vi } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { connectPlanningCenter, disconnectPlanningCenter, getPlanningCenterSetup, skipEvent } from "@/data/access/communications-calendar";
import { eventsOf } from "@/data/communications/planning-center";
import { PlanningCenterError, readCalendar, setPlanningCenterForTests } from "@/data/platform/planning-center";
import { auditEvents } from "./helpers";
import {
  NOW,
  later,
  KEY,
  page,
  PARENTS,
  COURSE,
  CHOIR,
  AWAY,
  admin,
  lead,
  sam,

  calls,
  connect,
  calendar,
  rows,
  planIt,
  setUpFile,
  setAnswer,
} from "./communications-calendar-setup";

setUpFile();

describe("reading Planning Center", () => {
  it("keeps each event once, on its first day, with the time and place people are told", () => {
    const events = eventsOf([page([...COURSE].reverse()), page([PARENTS, CHOIR, AWAY])], "2026-12-24")!;
    expect(events).toEqual([
      { id: "2", name: "Cooking course", onDate: "2027-01-13", time: "12:00 PM", place: "", listed: true },
      { id: "1", name: "Parent night", onDate: "2027-01-22", time: "6:30 PM", place: "Room 12", listed: true },
      { id: "3", name: "Choir practice", onDate: "2026-12-29", time: "6:00 PM", place: "", listed: false },
      { id: "4", name: "Riley is away", onDate: "2026-12-29", time: "", place: "", listed: false },
    ]);
  });

  it("starts from today, passes over what it can't read, and gives up on a page that isn't one", () => {
    expect(eventsOf([page(COURSE)], "2027-01-14")![0]!.onDate).toBe("2027-01-20");
    expect(eventsOf([{ data: [{ odd: true }, ...page([PARENTS]).data] }], "2026-12-24")).toHaveLength(1);
    expect(eventsOf([{ errors: [] }], "2026-12-24")).toBeNull();
  });

  it("follows the pages, and never takes a cut-off list for the whole", async () => {
    let n = 0;
    setPlanningCenterForTests(async () => page([PARENTS], n++ === 0 ? "more" : undefined));
    expect(await readCalendar(KEY, NOW, later(30))).toHaveLength(2);
    setPlanningCenterForTests(async () => page([PARENTS], "more"));
    await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("calls the calendar only, with the key in its header, and says no more than the kind of a failure", async () => {
    setPlanningCenterForTests(null);
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("secret words", { status: 401 }));
    try {
      const error = await readCalendar(KEY, NOW, later(30)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PlanningCenterError);
      expect(String(error)).toBe("PlanningCenterError: Planning Center call failed: refused");
      const [url, init] = fetched.mock.calls[0]!;
      expect(String(url)).toMatch(/^https:\/\/api\.planningcenteronline\.com\/calendar\/v2\/event_instances\?/);
      expect(String(url)).not.toContain("made-up");
      expect(init?.method ?? "GET").toBe("GET");
      expect((init?.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa("made-up-id:made-up-secret")}`);
      // Workers refuses "error", so a redirect is told apart by its answer.
      expect(init?.redirect).toBe("manual");
      fetched.mockClear();
      fetched.mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://elsewhere.example.org/" } }));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
      expect(fetched).toHaveBeenCalledTimes(1);
      fetched.mockResolvedValue(new Response("x".repeat(5_000_001)));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable" });
      fetched.mockRejectedValue(new Error("made-up-secret"));
      await expect(readCalendar(KEY, NOW, later(30))).rejects.toMatchObject({ kind: "unavailable", message: "Planning Center call failed: unavailable" });
    } finally {
      fetched.mockRestore();
    }
  });
});

describe("connecting", () => {
  it("is for admins alone, not for communications access", async () => {
    for (const actor of [sam, lead]) {
      await expect(getPlanningCenterSetup(actor)).rejects.toThrow(AccessRefusedError);
      expect(await connectPlanningCenter(actor, KEY, NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await disconnectPlanningCenter(actor)).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect((await calendar(actor)).events?.mayConnect ?? false).toBe(false);
    }
    expect((await calendar(admin)).events!.mayConnect).toBe(true);
    expect(await skipEvent(sam, "1", true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(calls).toEqual([]);
  });

  it("keeps the key sealed, and shows and records none of it", async () => {
    await connect();
    const [row] = await rows("planning_center_connection");
    expect(Buffer.from(row!.sealed as Buffer).toString("latin1")).not.toContain("made-up");
    expect(await getPlanningCenterSetup(admin)).toEqual({ ready: true, connection: { by: "Ada Admin", at: "2026-12-24", readAt: "December 24 at 12:00 PM", refused: false } });
    const told = JSON.stringify(await auditEvents());
    expect(told).toContain("planning_center.connected");
    expect(told).not.toMatch(/made-up|Parent night/);
  });

  it("keeps nothing when the key is refused, unanswered or can't be sealed", async () => {
    setAnswer(() => {
      throw new PlanningCenterError("refused");
    });
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    setAnswer(() => ({ odd: true }));
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(await connectPlanningCenter(admin, { id: " ", secret: "" }, NOW)).toMatchObject({ ok: false, error: { fields: { id: expect.any(String), secret: expect.any(String) } } });
    const refusals = (await auditEvents()).filter((e) => e.action === "planning_center.key_refused");
    expect(refusals).toMatchObject([{ outcome: "refused", details: { rule: "not_accepted" } }]);
    expect(JSON.stringify(refusals)).not.toContain("made-up");
    vi.stubEnv("GOOGLE_TOKEN_KEY", "");
    expect(await connectPlanningCenter(admin, KEY, NOW)).toMatchObject({ ok: false, error: { code: "not_ready" } });
    expect(await getPlanningCenterSetup(admin)).toEqual({ ready: false, connection: null });
    expect(await rows("planning_center_connection")).toEqual([]);
  });

  it("forgets the key and the events, and leaves the requests", async () => {
    await connect();
    await planIt();
    expect(await disconnectPlanningCenter(admin)).toMatchObject({ ok: true });
    expect(await rows("planning_center_event")).toEqual([]);
    expect(await rows("planning_center_connection")).toEqual([]);
    expect(await rows("communication_request")).toHaveLength(1);
    expect((await calendar(lead)).events!.connection).toBe("none");
  });
});
