// The real transport, with fetch mocked.

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { GOOGLE_SCOPES } from "@/data/platform/google-calendar/scopes";
import { GoogleCalendarError, googleErrorFields, type GoogleOAuthError } from "@/data/platform/google-calendar/errors";
import { accessToken } from "@/data/platform/google-calendar/church-connection";
import { exchangeAuthorizationCode, revoke } from "@/data/platform/google-calendar/authorization";
import { freeBusy } from "@/data/platform/google-calendar/free-busy";
import { connectRow, rowOf, setUpFile } from "./google-calendar-setup";

setUpFile();

describe("the real transport (fetch mocked; Google is never called)", () => {
  beforeEach(() => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
  });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("exchanges a code with the six form fields and never returns the response body in an error", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ access_token: "a1", refresh_token: "r1", scope: GOOGLE_SCOPES, id_token: "x.y.z" }));
    const grant = await exchangeAuthorizationCode({ code: "the-code", codeVerifier: "the-verifier", redirectUri: "https://app.example.org/settings/calendar/callback" });
    expect(grant).toMatchObject({ refreshToken: "r1", accessToken: "a1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(new URLSearchParams(String(init?.body)))).toEqual({
      grant_type: "authorization_code",
      code: "the-code",
      code_verifier: "the-verifier",
      client_id: "test-client-id",
      client_secret: "test-client-secret",
      redirect_uri: "https://app.example.org/settings/calendar/callback",
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    fetchMock.mockResolvedValueOnce(json({ error: "invalid_grant", error_description: "Bad code SECRET-DETAIL" }, 400));
    const failure = await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e);
    expect(failure).toMatchObject({ kind: "invalid_grant" });
    expect(JSON.stringify(failure) + String((failure as Error).message)).not.toContain("SECRET-DETAIL");
  });

  it("keeps Google's 4xx `error` as a safe enum plus the status, on the exchange and the refresh, and nothing else", async () => {
    await connectRow("1//refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const cases: [string, GoogleOAuthError][] = [
      ["invalid_client", "invalid_client"],
      ["redirect_uri_mismatch", "redirect_uri_mismatch"],
      ["unauthorized_client", "unauthorized_client"],
      ["invalid_request", "invalid_request"],
      ["unsupported_grant_type", "unsupported_grant_type"],
      ["access_denied", "access_denied"],
      ["sam@example.org", "other"],
    ];
    for (const [sent, expected] of cases) {
      fetchMock.mockReset().mockResolvedValue(json({ error: sent, error_description: "SECRET-DETAIL" }, 401));
      const failure = await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e);
      expect(failure).toMatchObject({ kind: "refused", detail: { status: 401, oauth: expected } });
      expect(googleErrorFields(failure)).toEqual({ kind: "refused", status: 401, oauth: expected });
      expect(JSON.stringify(failure) + String((failure as Error).message)).not.toMatch(/SECRET-DETAIL|sam@example/);
    }
    // The refresh shares the parser.
    fetchMock.mockReset().mockResolvedValue(json({ error: "invalid_client" }, 401));
    expect(googleErrorFields(await accessToken().catch((e: unknown) => e))).toEqual({ kind: "refused", status: 401, oauth: "invalid_client" });
    // invalid_grant keeps its kind; a non-JSON 4xx is "other"; 5xx and other errors carry no detail.
    fetchMock.mockReset().mockResolvedValue(json({ error: "invalid_grant" }, 400));
    expect(googleErrorFields(await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e))).toEqual({ kind: "invalid_grant", status: 400, oauth: "invalid_grant" });
    fetchMock.mockReset().mockResolvedValue(new Response("<html>nope</html>", { status: 400 }));
    expect(googleErrorFields(await exchangeAuthorizationCode({ code: "c", codeVerifier: "v", redirectUri: "r" }).catch((e: unknown) => e))).toEqual({ kind: "refused", status: 400, oauth: "other" });
    expect(googleErrorFields(new GoogleCalendarError("unavailable"))).toEqual({ kind: "unavailable" });
    expect(googleErrorFields(new Error("x"))).toEqual({ kind: "unknown" });
  });

  it("maps 429, 5xx, a rate-limit 403, a timeout and a network error to unavailable (retried twice), other 403 to refused, 404 to not_found", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(async () => json({}, 429));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockReset().mockImplementation(async () => json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, 403));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockReset().mockImplementation(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });

    fetchMock.mockReset().mockImplementation(async () => json({ error: { errors: [{ reason: "forbidden" }] } }, 403));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "refused" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset().mockImplementation(async () => json({}, 404));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "not_found" });

    fetchMock.mockReset().mockImplementation(async () => json({}, 503));
    await expect(revoke("t")).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("refreshes for each use (never stored), calls free/busy with the church time zone, and revokes with a form body", async () => {
    await connectRow("1//real-looking-refresh");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(json({ access_token: "acc-1" }));
    fetchMock.mockResolvedValueOnce(json({ calendars: { primary: { busy: [{ start: "2026-12-17T15:00:00Z", end: "2026-12-17T16:00:00Z" }] } } }));
    const blocks = await freeBusy(new Date("2026-12-17T00:00:00Z"), new Date("2026-12-18T00:00:00Z"));
    expect(blocks).toHaveLength(1);
    const [refreshCall, busyCall] = fetchMock.mock.calls;
    expect(Object.fromEntries(new URLSearchParams(String(refreshCall[1]?.body)))).toMatchObject({ grant_type: "refresh_token", refresh_token: "1//real-looking-refresh" });
    expect(busyCall[0]).toBe("https://www.googleapis.com/calendar/v3/freeBusy");
    expect((busyCall[1]?.headers as Record<string, string>).authorization).toBe("Bearer acc-1");
    expect(JSON.parse(String(busyCall[1]?.body))).toEqual({ timeMin: "2026-12-17T00:00:00.000Z", timeMax: "2026-12-18T00:00:00.000Z", timeZone: "America/Chicago", items: [{ id: "primary" }] });
    // No access token is stored anywhere in the row.
    expect(Buffer.from((await rowOf()).refreshTokenSealed).toString("latin1")).not.toContain("acc-1");

    fetchMock.mockResolvedValueOnce(json({}));
    await revoke("1//real-looking-refresh");
    const [revokeUrl, revokeInit] = fetchMock.mock.calls.at(-1)!;
    expect(revokeUrl).toBe("https://oauth2.googleapis.com/revoke");
    expect(String(revokeInit?.body)).toBe("token=1%2F%2Freal-looking-refresh");
  });

  it("a refresh answer of invalid_grant sets Reconnect needed", async () => {
    const id = await connectRow();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: "invalid_grant" }, 400));
    await expect(freeBusy(new Date(), new Date())).rejects.toMatchObject({ kind: "invalid_grant" });
    expect(await getDb().select().from(calendarConnection).where(eq(calendarConnection.id, id))).toMatchObject([{ status: "reconnect_needed" }]);
  });
});
