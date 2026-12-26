// What picking a time records, exports and refuses.

import { eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { confirmRequestedInterview } from "@/data/access/interview-confirm";
import { noneWork } from "@/data/access/interview-none-work";
import { listContacts } from "@/data/access/messages";
import { exportCandidate } from "@/data/access/exports";
import { deleteCandidate } from "@/data/access/candidates";
import { user } from "@/data/core/schema";
import { application, interview, interviewSlot } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState } from "@/data/platform/google-calendar/fake-state";
import { actorFor, addUser, clearEmails } from "./helpers";
import { flush, world, startIn, emails, events, offer, ctx, pickTime, confirm, tokenFor2, setUpFile } from "./interview-pick-setup";

setUpFile();

describe("INV-5, INV-7, INV-9", () => {
  it("the Pick a time email counts as contact", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const { lastContact } = await listContacts(hm, sam, new Date());
    expect(lastContact).toBeTruthy();
    expect(lastContact?.noContact).toBe(false);
  });

  it("audit details hold ids, enums and counts only: no note, address or time", async () => {
    const { hm, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await noneWork(token, interviewId, "A private note about my schedule", ctx);
    await pickTime(token, interviewId, startIn(9), ctx);
    await pickTime(token, interviewId, picked, ctx);
    await confirm(hm, interviewId);
    const actions = ["interview.times_offered", "interview.none_work", "interview.pick_refused", "interview.time_requested", "interview.confirmed"];
    for (const action of actions) {
      const found = await events(action);
      expect(found.length, action).toBeGreaterThan(0);
      const text = JSON.stringify(found.map((e) => e.details));
      expect(text, action).not.toContain("@");
      expect(text, action).not.toContain("private note");
      expect(text, action).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    }
    const logged = vi.spyOn(console, "error");
    expect(logged).not.toHaveBeenCalledWith(expect.stringContaining("private note"));
  });

  it("the export lists each interview's slots and the none-work fields; delete candidate deletes the slots", async () => {
    const { hm, sam } = await world();
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    const { interviewId } = await offer(hm, sam);
    await noneWork(await tokenFor2(), interviewId, "Not these weeks.", ctx);
    const [{ personId }] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, sam));
    const exported = await exportCandidate(hm, personId);
    expect(exported.ok, JSON.stringify(exported)).toBe(true);
    if (!exported.ok) return;
    const zip = unzipSync(new Uint8Array(await new Response(exported.body).arrayBuffer()));
    const record = JSON.parse(strFromU8(zip["record.json"]));
    const [exportedInterview] = record.applications[0].interviews;
    expect(exportedInterview.slots).toHaveLength(3);
    expect(exportedInterview).toMatchObject({ noneWorkNote: "Not these weeks.", offerMode: "slots", status: "offered" });
    expect(exportedInterview.offeredAt).toBeTruthy();

    const result = await deleteCandidate(admin, sam, { confirmName: "Sam Rivera" });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(await getDb().select().from(interviewSlot)).toEqual([]);
    expect(await getDb().select().from(interview)).toEqual([]);
    // Never a Google call for a time that was only offered (D14-6).
    expect((await readFakeState()).calls.filter((c) => c.method === "DELETE")).toEqual([]);
  });
});

describe("an interviewer who loses candidate.view while times are offered (story 19.1)", () => {
  it("is not asked to confirm and is not invited", async () => {
    const { hm, pat, sam } = await world({ connected: false });
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()], placeKind: "video", place: "https://meet.example.org/x" });
    const token = await tokenFor2();
    await getDb().update(user).set({ appRole: "staff" }).where(eq(user.id, pat.id));
    await clearEmails();
    expect(await pickTime(token, interviewId, picked, ctx)).toMatchObject({ status: 200, body: { ok: true } });
    await flush();
    expect((await emails()).map((m) => m.to)).toEqual(["hm@example.org"]);
    // The manager is now the only one who must answer, so the plain Confirm books it.
    const confirmed = await confirmRequestedInterview(hm, interviewId, { source: "card" });
    expect(confirmed.ok, JSON.stringify(confirmed)).toBe(true);
    await flush();
    expect((await emails()).map((m) => m.to)).not.toContain("pat@example.org");
  });
});
