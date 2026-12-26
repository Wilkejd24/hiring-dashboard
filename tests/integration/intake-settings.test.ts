// The role's public fields, the pruning of attempts and the time counter.

import { describe, expect, it } from "vitest";
import { listJobs } from "@/data/access/public";
import { pruneIntakeAttempts } from "@/data/access/intake-attempt-pruning";
import { getRole, updateRolePublic } from "@/data/access/roles";
import { elapsedBucket } from "@/data/hiring/intake";
import { intakeAttempt } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents } from "./helpers";
import { post, OK_BODY, setup, suiteHooks } from "./intake-setup";

describe("story 4.1: apply for an open role", () => {
  suiteHooks();

  it("E04-REQ-01, 39: the hiring manager sets the public fields; an interviewer is refused and recorded", async () => {
    const { hm, interviewer, listed } = await setup();
    const refused = await updateRolePublic(interviewer, listed.id, { publicDescription: "Hacked", takesApplications: false });
    expect(refused).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const events = await auditEvents();
    const refusal = events.filter((e) => e.action === "role.updated" && e.outcome === "refused");
    expect(refusal).toHaveLength(1);
    expect(refusal[0]).toMatchObject({ actorUserId: interviewer.userId, recordId: listed.id });
    expect((await getRole(hm, listed.id))!.role.publicDescription).toBe("Lead our youth.\nFull time.");

    const noDescription = await updateRolePublic(hm, listed.id, { publicDescription: "  ", takesApplications: true });
    expect(noDescription).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { publicDescription: expect.stringMatching(/public description/) } } });
    const tooLong = await updateRolePublic(hm, listed.id, { publicDescription: "x".repeat(5001), takesApplications: false });
    expect(tooLong.ok).toBe(false);

    const off = await updateRolePublic(hm, listed.id, { publicDescription: "Lead our youth.\r\nFull time.", takesApplications: false });
    expect(off.ok && off.data.takesApplications).toBe(false);
    const updated = (await auditEvents()).filter((e) => e.action === "role.updated" && e.outcome === "allowed");
    expect(updated.at(-1)!.details).toEqual({ fields: ["takesApplications"], takesApplications: false });
    expect(JSON.stringify(updated)).not.toContain("youth");
    expect(await listJobs()).toEqual([]);
  });

  it("the cron tick deletes intake attempts older than 2 days and records the count as the system", async () => {
    const { listed } = await setup();
    expect(await post(listed.id, {})).toEqual({ status: 200, body: OK_BODY });
    const now = new Date();
    expect(await pruneIntakeAttempts(now)).toBe(0);
    expect(await pruneIntakeAttempts(new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000))).toBe(2);
    expect(await getDb().select().from(intakeAttempt)).toEqual([]);
    const pruned = (await auditEvents()).filter((e) => e.action === "intake_attempt.pruned");
    expect(pruned).toHaveLength(1);
    expect(pruned[0].details).toEqual({ count: 2, actor: "system" });
  });
});

describe("elapsedBucket (counter-metric)", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const ago = (minutes: number) => String(now.getTime() - minutes * 60_000);
  it.each([
    [undefined, "unknown"],
    ["", "unknown"],
    ["abc", "unknown"],
    [String(now.getTime() + 60_000), "unknown"],
    [ago(0), "<5m"],
    [ago(4.99), "<5m"],
    [ago(5), "5-15m"],
    [ago(14.99), "5-15m"],
    [ago(15), "15-30m"],
    [ago(29.99), "15-30m"],
    [ago(30), ">30m"],
  ])("%s → %s", (startedAt, bucket) => {
    expect(elapsedBucket(startedAt, now)).toBe(bucket);
  });
});
