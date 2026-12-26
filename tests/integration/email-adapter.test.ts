import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The Resend transport (AD-11), against a stubbed SDK: tests never reach Resend. */

const resend = vi.hoisted(() => ({ send: vi.fn(), post: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
    post = resend.post;
  },
}));

const { EmailKeyUsedError, EmailRefusedError, sendEmail, sendToSeveral } = await import("@/data/platform/email");

const message = { to: "sam@example.org", subject: "Hi", text: "Hello", html: "<p>Hello</p>", replyTo: "quincy@example.org", idempotencyKey: "key-1" };

describe("Resend transport", () => {
  let saved: Record<string, string | undefined>;
  beforeEach(() => {
    saved = { EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT, RESEND_API_KEY: process.env.RESEND_API_KEY };
    delete process.env.EMAIL_TRANSPORT;
    process.env.RESEND_API_KEY = "re_test_dummy";
    resend.send.mockReset();
    resend.post.mockReset();
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("E14-REQ-17: passes attachments to Resend as bytes with their content type; none are sent when there are none", async () => {
    resend.send.mockResolvedValue({ data: { id: "re_att" }, error: null });
    await sendEmail({ ...message, attachments: [{ filename: "invite.ics", content: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", contentType: "text/calendar; method=REQUEST" }] });
    const [payload] = resend.send.mock.calls[0];
    expect(payload.attachments).toHaveLength(1);
    expect(payload.attachments[0]).toMatchObject({ filename: "invite.ics", contentType: "text/calendar; method=REQUEST" });
    expect(Buffer.from(payload.attachments[0].content).toString("utf8")).toBe("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
    resend.send.mockClear();
    await sendEmail(message);
    expect(resend.send.mock.calls[0][0]).not.toHaveProperty("attachments");
  });

  it("E14-REQ-17: the capture transport writes each attachment's filename, content type and content into the JSON line", async () => {
    process.env.EMAIL_TRANSPORT = "capture";
    const { rm, readFile } = await import("node:fs/promises");
    const { captureFile } = await import("@/data/platform/email");
    await rm(captureFile(), { force: true });
    await sendEmail({ ...message, attachments: [{ filename: "invite.ics", content: "BEGIN:VCALENDAR", contentType: "text/calendar; method=REQUEST" }] });
    const line = JSON.parse((await readFile(captureFile(), "utf8")).trim());
    expect(line.attachments).toEqual([{ filename: "invite.ics", content: "BEGIN:VCALENDAR", contentType: "text/calendar; method=REQUEST" }]);
    await rm(captureFile(), { force: true });
  });

  it("sends replyTo in the payload and the idempotency key as the request option; returns Resend's id", async () => {
    resend.send.mockResolvedValue({ data: { id: "re_123" }, error: null });
    expect(await sendEmail(message)).toEqual({ id: "re_123" });
    const [payload, options] = resend.send.mock.calls[0];
    expect(payload).toMatchObject({ to: "sam@example.org", subject: "Hi", text: "Hello", html: "<p>Hello</p>", replyTo: "quincy@example.org", from: "Hiring dashboard <test@example.org>" });
    expect(payload).not.toHaveProperty("idempotencyKey");
    expect(options).toEqual({ idempotencyKey: "key-1" });
  });

  it("21.11: sends to several with a copy, a file that is base64 already as it is, and stops waiting after the time given", async () => {
    resend.post.mockResolvedValue({ data: { id: "re_9" }, error: null });
    const large = { ...message, subject: "Kościół “report”", to: ["a@example.org", "b@example.org"], cc: ["sam@example.org"], timeoutMs: 5 };
    expect(await sendToSeveral({ ...large, attachments: [{ filename: "r.pdf", contentType: "application/pdf", base64: ["JVBE", "Rg=="] }, { filename: "a.txt", contentType: "text/plain", content: "hi" }] })).toEqual({ id: "re_9" });
    expect(resend.send).not.toHaveBeenCalled();
    const [path, , options] = resend.post.mock.calls[0];
    expect(path).toBe("/emails");
    // The names Resend's API uses, which the SDK writes for other messages.
    expect(JSON.parse(new TextDecoder().decode(options.body))).toEqual({
      from: "Hiring dashboard <test@example.org>",
      to: ["a@example.org", "b@example.org"],
      cc: ["sam@example.org"],
      reply_to: "quincy@example.org",
      subject: "Kościół “report”",
      text: "Hello",
      html: "<p>Hello</p>",
      attachments: [{ filename: "r.pdf", content: "JVBERg==", content_type: "application/pdf" }, { filename: "a.txt", content: "aGk=", content_type: "text/plain" }],
    });
    expect(options.idempotencyKey).toBe("key-1");
    await vi.waitFor(() => expect(options.signal.aborted).toBe(true));
    resend.post.mockResolvedValue({ data: null, error: { name: "validation_error", message: "a@example.org", statusCode: 422 } });
    await expect(sendToSeveral({ ...large, attachments: [{ filename: "r.pdf", contentType: "application/pdf", base64: ["JVBERg=="] }] })).rejects.toBeInstanceOf(EmailRefusedError);
  });

  it("21.11: a key used before for another message is EmailKeyUsedError", async () => {
    resend.send.mockResolvedValue({ data: null, error: { name: "invalid_idempotent_request", statusCode: 409, message: "x" } });
    await expect(sendEmail(message)).rejects.toBeInstanceOf(EmailKeyUsedError);
    resend.send.mockResolvedValue({ data: null, error: { name: "concurrent_idempotent_requests", statusCode: 409, message: "x" } });
    await expect(sendEmail(message)).rejects.not.toBeInstanceOf(EmailKeyUsedError);
  });

  it("a 4xx refusal is EmailRefusedError", async () => {
    resend.send.mockResolvedValue({ data: null, error: { name: "validation_error", message: "sam@example.org is not allowed", statusCode: 422 } });
    const error = await sendEmail(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailRefusedError);
    expect((error as Error).message).not.toContain("sam@example.org");
  });

  it.each([
    ["429 rate limit", { name: "rate_limit_exceeded", statusCode: 429 }],
    ["409 idempotency conflict", { name: "invalid_idempotent_request", statusCode: 409 }],
    ["500", { name: "internal_server_error", statusCode: 500 }],
    ["no status (network application_error)", { name: "application_error", statusCode: null }],
  ])("%s is a plain Error (unreachable)", async (_name, err) => {
    resend.send.mockResolvedValue({ data: null, error: { ...err, message: "sam@example.org" } });
    const error = await sendEmail(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(EmailRefusedError);
    expect((error as Error).message).not.toContain("sam@example.org");
  });
});
