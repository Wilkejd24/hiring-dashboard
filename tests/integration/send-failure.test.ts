import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data/platform/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/platform/email")>()),
  sendEmail: vi.fn(async () => {
    throw new Error("Resend is down");
  }),
}));

const { requestSignInLink, SIGN_IN_CONFIRMATION } = await import("@/data/identity/sign-in");
const { addUser, resetDatabase } = await import("./helpers");

describe("E01-REQ-01 send failure", () => {
  beforeEach(async () => {
    await resetDatabase();
    await addUser({ email: "manager@example.org" });
  });

  it("logs the failure and shows the same confirmation", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await requestSignInLink({ email: "manager@example.org" }, new Headers());
    expect(result).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
    expect(log).toHaveBeenCalledWith("sign_in_link.send_failed", { userId: expect.any(String), error: "Error" });
    // AD-15: the error's kind only, never its message, the link or its token.
    expect(JSON.stringify(log.mock.calls)).not.toContain("Resend is down");
    expect(JSON.stringify(log.mock.calls)).not.toContain("token=");
    log.mockRestore();
  });
});
