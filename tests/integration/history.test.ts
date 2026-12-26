import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { moveStage } from "@/data/access/moves";
import { getRole } from "@/data/access/roles";
import { latestStageEntry } from "@/data/hiring/history";
import { applicationHistory } from "@/data/hiring/schema";
import { timeAgo } from "@/components/formatting/format";
import { actorFor, addCandidateOk, addUser, openRole, ownerDb, resetDatabase } from "./helpers";

/** Story 9.2 (E09-REQ-05, 06, 26): the profile header says who moved the candidate into the stage, and when. */

const T = (iso: string) => new Date(iso);

describe("latestStageEntry (the rule)", () => {
  it("E09-REQ-05: the newest stage move with a staff actor is 'moved' with that name", () => {
    const entry = latestStageEntry([
      { kind: "note_added", occurredAt: T("2026-12-14T10:00:00Z"), actorName: "Chad" },
      { kind: "stage_changed", occurredAt: T("2026-12-12T10:00:00Z"), actorName: "Hana" },
      { kind: "stage_changed", occurredAt: T("2026-12-13T10:00:00Z"), actorName: "Ada" },
      { kind: "added", occurredAt: T("2026-12-01T10:00:00Z"), actorName: "Hana" },
    ]);
    expect(entry).toEqual({ moved: true, by: "Ada", at: T("2026-12-13T10:00:00Z") });
  });

  it("E09-REQ-06: an import, an application or a move with no staff actor gives the date only", () => {
    expect(latestStageEntry([{ kind: "imported", occurredAt: T("2026-12-01T10:00:00Z"), actorName: null }])).toEqual({ moved: false, at: T("2026-12-01T10:00:00Z") });
    expect(latestStageEntry([{ kind: "applied", occurredAt: T("2026-12-01T10:00:00Z"), actorName: null }])).toEqual({ moved: false, at: T("2026-12-01T10:00:00Z") });
    expect(
      latestStageEntry([
        { kind: "added", occurredAt: T("2026-12-01T10:00:00Z"), actorName: "Hana" },
        { kind: "stage_changed", occurredAt: T("2026-12-02T10:00:00Z"), actorName: null },
      ]),
    ).toEqual({ moved: false, at: T("2026-12-02T10:00:00Z") });
    // Added by a person is not a move.
    expect(latestStageEntry([{ kind: "added", occurredAt: T("2026-12-01T10:00:00Z"), actorName: "Hana" }])).toEqual({ moved: false, at: T("2026-12-01T10:00:00Z") });
    expect(latestStageEntry([])).toBeNull();
    expect(latestStageEntry([{ kind: "note_added", occurredAt: T("2026-12-01T10:00:00Z"), actorName: "Hana" }])).toBeNull();
  });
});

describe("through the profile read", () => {
  beforeEach(resetDatabase);

  it("E09-REQ-05: after Hana moves Sam, the profile's history says so; a candidate no one has moved says 'since'", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm);
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
    const stages = (await getRole(hm, role.id))!.role.currentVersion.definition.stages;
    expect(await moveStage(hm, sam, { stageId: stages[1].id })).toMatchObject({ ok: true });

    const moved = latestStageEntry((await getApplication(hm, sam, role.id))!.history);
    expect(moved).toMatchObject({ moved: true, by: "Hana Manager" });
    const untouched = latestStageEntry((await getApplication(hm, kim, role.id))!.history);
    expect(untouched).toMatchObject({ moved: false });

    // An applicant's own entry (no staff actor) written later wins and shows no name.
    await ownerDb().insert(applicationHistory).values({ id: uuidv7(), applicationId: sam, occurredAt: new Date(Date.now() + 1000), actorUserId: null, kind: "stage_changed", fromValue: null, toValue: null });
    expect(latestStageEntry((await getApplication(hm, sam, role.id))!.history)).toMatchObject({ moved: false });
  });
});

describe("timeAgo", () => {
  const now = T("2026-12-15T12:00:00Z");
  it("reads naturally and never goes negative", () => {
    expect(timeAgo(T("2026-12-15T11:59:40Z"), now)).toBe("just now");
    expect(timeAgo(T("2026-12-15T12:00:30Z"), now)).toBe("just now");
    expect(timeAgo(T("2026-12-15T11:59:00Z"), now)).toBe("1 minute ago");
    expect(timeAgo(T("2026-12-15T11:15:00Z"), now)).toBe("45 minutes ago");
    expect(timeAgo(T("2026-12-15T11:00:00Z"), now)).toBe("1 hour ago");
    expect(timeAgo(T("2026-12-14T12:00:00Z"), now)).toBe("1 day ago");
    expect(timeAgo(T("2026-12-05T12:00:00Z"), now)).toBe("10 days ago");
    expect(timeAgo(T("2026-09-15T12:00:00Z"), now)).toBe("3 months ago");
  });
});
