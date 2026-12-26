import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { LinkActor } from "@/data/access";
import { getApplicantPage } from "@/data/access/applicant";
import { getApplication } from "@/data/access/candidates";
import { getReviewCandidate, nameViewer, openShareLink } from "@/data/access/review";
import { archiveCandidate } from "@/data/access/candidates";
import { declineApplication } from "@/data/access/moves";
import { getRole, listRoles } from "@/data/access/roles";
import { createShareLink } from "@/data/access/share-links";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

/** Story 9.1 (E09-REQ-01..04, 26): "Not opened" until a staff user first opens the profile. */

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Roe", email: "sam@example.org" });
  return { hm, chad, role, kim, sam };
}

const row = async (id: string) => (await getDb().select().from(application).where(eq(application.id, id)))[0];

describe("not yet opened", () => {
  beforeEach(resetDatabase);

  it("E09-REQ-01, 03: a new application is not opened; the list and the home count it until opened", async () => {
    const { hm, role, kim, sam } = await setup();
    expect((await row(kim)).firstOpenedAt).toBeNull();
    const page = await getRole(hm, role.id);
    expect(page!.applications.map((a) => a.firstOpenedAt)).toEqual([null, null]);
    expect((await listRoles(hm)).find((r) => r.id === role.id)).toMatchObject({ notOpenedCount: 2, stageCounts: [{ name: "Applied", count: 2 }] });

    await getApplication(hm, kim, role.id);
    expect((await listRoles(hm)).find((r) => r.id === role.id)).toMatchObject({ notOpenedCount: 1 });
    const after = await getRole(hm, role.id);
    expect(after!.applications.find((a) => a.id === kim)!.firstOpenedAt).toBeInstanceOf(Date);
    expect(after!.applications.find((a) => a.id === sam)!.firstOpenedAt).toBeNull();
  });

  it("E09-REQ-02: two users open it; the first open is kept, once", async () => {
    const { hm, chad, role, kim } = await setup();
    await getApplication(chad, kim, role.id);
    const first = await row(kim);
    expect(first.firstOpenedBy).toBe(chad.userId);
    await getApplication(hm, kim, role.id);
    await getApplication(chad, kim, role.id);
    const later = await row(kim);
    expect(later.firstOpenedBy).toBe(chad.userId);
    expect(later.firstOpenedAt!.getTime()).toBe(first.firstOpenedAt!.getTime());
    const views = (await auditEvents()).filter((e) => e.action === "application.viewed");
    expect(views.map((e) => (e.details as { firstOpen: boolean }).firstOpen)).toEqual([true, false, false]);
    for (const e of views) expect(nonIdDetails(e.details as Record<string, unknown>, new Set())).toEqual([]);
  });

  it("E09-REQ-02: an unknown application or one in another role records nothing", async () => {
    const { hm, kim } = await setup();
    const other = await openRole(hm, "Worship Leader");
    expect(await getApplication(hm, kim, other.id)).toBeNull();
    expect((await row(kim)).firstOpenedAt).toBeNull();
  });

  it("E09-REQ-04: a share-link view and an applicant-page view do not count as opening", async () => {
    const { hm, role, kim } = await setup();
    const created = await createShareLink(hm, role.id, { label: "Committee", applicationIds: [kim] });
    if (!created.ok) throw new Error("create failed");
    const opened = await openShareLink(created.data.token, null);
    if (opened.kind !== "open") throw new Error("not open");
    const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Ruth Elder");
    if (!named.ok) throw new Error(named.message);
    const holder: LinkActor = { kind: "link", shareLinkId: opened.linkId, viewerId: named.viewerId };
    expect(await getReviewCandidate(holder, kim)).toMatchObject({ applicationId: kim });

    const issued = await getDb().transaction((tx) => issueLinkTx(tx, kim));
    expect(await getApplicantPage(issued!.token, { ip: null })).toMatchObject({ state: "ok" });

    expect((await row(kim)).firstOpenedAt).toBeNull();
    expect((await listRoles(hm)).find((r) => r.id === role.id)).toMatchObject({ notOpenedCount: 2, stageCounts: [{ name: "Applied", count: 2 }] });
  });

  it("E09-REQ-03: declined and archived applications are not counted", async () => {
    const { hm, role, kim, sam } = await setup();
    const third = await addCandidateOk(hm, role.id, { name: "Pat Doe", email: "pat@example.org" });
    expect((await listRoles(hm)).find((r) => r.id === role.id)).toMatchObject({ notOpenedCount: 3 });
    expect(await declineApplication(hm, kim, { reason: "Not a fit." })).toMatchObject({ ok: true });
    expect(await archiveCandidate(hm, sam)).toMatchObject({ ok: true });
    expect((await listRoles(hm)).find((r) => r.id === role.id)).toMatchObject({ notOpenedCount: 1 });
    expect(third).toBeTruthy();
  });
});
