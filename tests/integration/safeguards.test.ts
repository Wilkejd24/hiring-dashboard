import { beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { recordHire } from "@/data/access/moves";
import { application, applicationHistory, safeguardCheck } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/**
 * The background check left hiring on 2026-12-22 (hiring manager's decision, replacing E06-REQ-24..27): it blocks
 * nothing, and what was recorded before stays readable.
 */
describe("background check after 2026-12-22", () => {
  beforeEach(resetDatabase);

  it("past entries stay on the timeline, the stored row is kept, and an uncleared one blocks nothing", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm, "Youth Pastor", { worksWithMinors: true });
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    await getDb().insert(safeguardCheck).values({ applicationId: sam, item: "background_check", state: "not_cleared", setBy: hm.userId });
    await getDb().insert(applicationHistory).values({
      id: uuidv7(),
      applicationId: sam,
      actorUserId: hm.userId,
      kind: "safeguard_check_updated",
      fromValue: "background_check",
      toValue: "not_cleared",
    });

    expect(await recordHire(hm, sam, { reason: "Approved by the consistory.", startDate: HIRE_START })).toMatchObject({ ok: true });
    expect((await getDb().select().from(application).where(eq(application.id, sam)))[0].outcome).toBe("hired");
    expect((await getApplication(hm, sam))!.history).toContainEqual(
      expect.objectContaining({ kind: "safeguard_check_updated", from: "Background check", to: "Not cleared" }),
    );
    expect(await getDb().select({ state: safeguardCheck.state }).from(safeguardCheck)).toEqual([{ state: "not_cleared" }]);
  });
});
