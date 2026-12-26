// The human check on the public form.

import { afterEach, describe, expect, it, vi } from "vitest";
import { auditEvents } from "./helpers";
import { post, counts, store, setup, suiteHooks, setHuman } from "./intake-setup";

describe("story 4.1: apply for an open role", () => {
  suiteHooks();

  it("Turnstile unavailable answers 503, records nothing and saves nothing", async () => {
    const { listed } = await setup();
    setHuman("unavailable");
    const answer = await post(listed.id, {});
    expect(answer).toEqual({
      status: 503,
      body: { ok: false, error: { code: "human_check_unavailable", message: "We couldn't check the form just now. Please try again in a few minutes." } },
    });
    expect((await auditEvents()).filter((e) => e.action === "intake.refused")).toEqual([]);
    expect(await counts()).toEqual({ people: 0, applications: 0, documents: 0 });
    expect(store.keys()).toEqual([]);
  });

  it("with TURNSTILE_SITE_KEY set the apply page renders the widget with data-action TURNSTILE_ACTION", async () => {
    const { listed } = await setup();
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key-123");
    try {
      const { renderToStaticMarkup } = await import("react-dom/server");
      const { default: ApplyPage } = await import("@/app/(apply)/jobs/[roleId]/apply/page");
      const { TURNSTILE_ACTION } = await import("@/data/platform/captcha");
      const html = renderToStaticMarkup(await ApplyPage({ params: Promise.resolve({ roleId: listed.id }) }));
      const widget = html.match(/<div[^>]*class="cf-turnstile"[^>]*>/)?.[0] ?? "";
      expect(widget).toContain('data-sitekey="site-key-123"');
      expect(widget).toContain(`data-action="${TURNSTILE_ACTION}"`);
      expect(TURNSTILE_ACTION).toBe("apply");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("the Turnstile adapter (AD-E4-4)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const TOKEN = "turnstile-token-XYZ123";
  const IP = "192.0.2.55";

  it("unless both keys are set the check is skipped without calling out", async () => {
    const { verifyHuman } = await import("@/data/platform/captcha");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    expect(await verifyHuman(TOKEN, IP)).toBe("skipped");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    expect(await verifyHuman(TOKEN, IP)).toBe("skipped");
    expect(error).toHaveBeenCalledWith("turnstile.misconfigured", { missing: "TURNSTILE_SITE_KEY" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("with both keys: success false fails, success true passes, HTTP 500 or a network error is unavailable; no token or address is logged", async () => {
    const { verifyHuman } = await import("@/data/platform/captcha");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    const logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: false }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "localhost", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    fetchSpy.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    expect(await verifyHuman(TOKEN, IP)).toBe("unavailable");
    fetchSpy.mockRejectedValueOnce(new TypeError(`fetch failed ${TOKEN} ${IP}`));
    expect(await verifyHuman(TOKEN, IP)).toBe("unavailable");
    expect(await verifyHuman(null, IP)).toBe("failed");
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(printed).not.toContain(TOKEN);
    expect(printed).not.toContain(IP);
  });

  it("siteverify must report BETTER_AUTH_URL's host and the apply action: a mismatch of either fails, both matching passes", async () => {
    const { TURNSTILE_ACTION, verifyHuman } = await import("@/data/platform/captcha");
    expect(TURNSTILE_ACTION).toBe("apply");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_SITE_KEY", "site");
    vi.stubEnv("BETTER_AUTH_URL", "https://hiring.example.org");
    const logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "evil.example", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org", action: "login" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "hiring.example.org", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    // An unset or unparsable BETTER_AUTH_URL skips only the hostname comparison.
    vi.stubEnv("BETTER_AUTH_URL", "not a url");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "anything.example", action: "apply" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("passed");
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, hostname: "anything.example", action: "other" }));
    expect(await verifyHuman(TOKEN, IP)).toBe("failed");
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    for (const secret of [TOKEN, IP, "evil.example", "hiring.example.org"]) expect(printed).not.toContain(secret);
  });
});
