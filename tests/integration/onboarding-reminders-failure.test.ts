import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The email service is down: every send fails (E08-REQ-53).
vi.mock("@/data/platform/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/platform/email")>()),
  sendEmail: vi.fn(async () => {
    throw new Error("Resend is down");
  }),
}));

const { recordHire } = await import("@/data/access/moves");
const { startOnboarding } = await import("@/data/access/onboarding");
const { runOnboardingReminders } = await import("@/data/access/onboarding-reminders");
const { message } = await import("@/data/comms/schema");
const { churchDate } = await import("@/data/core/church-date");
const { STARTER_TEMPLATE_ID } = await import("@/data/hiring/onboarding-template-model");
const { onboarding } = await import("@/data/hiring/schema");
const { addDays } = await import("@/data/hiring/start-date");
const { getDb } = await import("@/data/platform/db");
const { actorFor, addCandidateOk, addUser, openRole, resetDatabase } = await import("./helpers");

describe("E08-REQ-53: a reminder the email service refuses", () => {
  beforeEach(resetDatabase);

  it("is recorded as Failed on the profile, is not sent again by the next run, and logs no address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm, "Youth Pastor");
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    await recordHire(hm, sam, { reason: "Vote", startDate: addDays(churchDate(new Date()), 7) });
    await startOnboarding(hm, sam, { templateId: STARTER_TEMPLATE_ID });
    await getDb().update(onboarding).set({ welcomeSentAt: new Date(Date.now() - 36 * 3600_000) }).where(eq(onboarding.applicationId, sam));
    expect(await runOnboardingReminders(new Date())).toEqual({ considered: 1, sent: 0, failed: 1 });
    const rows = (await getDb().select().from(message)).filter((m) => m.kind === "welcome_reminder");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "failed", redacted: true });
    // Never retried automatically: the claim stands. Staff see Failed on the profile and send the welcome again for a new link.
    expect(await runOnboardingReminders(new Date())).toEqual({ considered: 0, sent: 0, failed: 0 });
    expect(JSON.stringify(log.mock.calls)).not.toContain("sam@example.org");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Resend is down");
    log.mockRestore();
  });
});
