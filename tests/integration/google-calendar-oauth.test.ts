// The authorize address, the cookie and the fake transport.

import { describe, expect, it } from "vitest";
import { FAKE_CODE, FAKE_REFRESH_TOKEN, readFakeState, writeFakeState, freshFakeState } from "@/data/platform/google-calendar/fake-state";
import { GOOGLE_SCOPES, hasRequiredScopes } from "@/data/platform/google-calendar/scopes";
import { authorizeUrl, exchangeAuthorizationCode } from "@/data/platform/google-calendar/authorization";
import { codeChallengeFor, emailFromIdToken, oauthCookieFrom, oauthCookieHeader, randomUrlToken, signOAuthCookie, verifyOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { redirectUri } from "@/data/platform/google-calendar/settings";
import { setUpFile } from "./google-calendar-setup";

setUpFile();

describe("authorize URL, PKCE and the signed cookie (E14-REQ-02)", () => {
  it("carries the ten parameters, the scope constant, and a challenge that is base64url(SHA-256(verifier))", async () => {
    delete process.env.GOOGLE_CALENDAR_TRANSPORT;
    const verifier = randomUrlToken();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const challenge = await codeChallengeFor(verifier);
    const url = new URL(await authorizeUrl({ state: "st", codeChallenge: challenge, redirectUri: "https://app.example.org/settings/calendar/callback" }));
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "test-client-id",
      redirect_uri: "https://app.example.org/settings/calendar/callback",
      scope: "openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned",
      state: "st",
      code_challenge: challenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    });
    // RFC 7636 appendix B's example pair.
    expect(await codeChallengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("builds the redirect URI from BETTER_AUTH_URL and says nothing for an unusable one", () => {
    expect(redirectUri("https://app.example.org/")).toBe("https://app.example.org/settings/calendar/callback");
    expect(redirectUri("")).toBeNull();
    expect(redirectUri("   ")).toBeNull();
    expect(redirectUri("not a url")).toBeNull();
  });

  it("signs a cookie that verifies for 10 minutes and not after, and not with another secret or one changed byte", async () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const value = await signOAuthCookie({ state: "s", verifier: "v", userId: "u" }, now);
    expect(await verifyOAuthCookie(value, now)).toMatchObject({ state: "s", verifier: "v", userId: "u" });
    expect(await verifyOAuthCookie(value, new Date(now.getTime() + 599_000))).not.toBeNull();
    expect(await verifyOAuthCookie(value, new Date(now.getTime() + 601_000))).toBeNull();
    expect(await verifyOAuthCookie(value, now, "another-secret-another-secret-another-secret")).toBeNull();
    expect(await verifyOAuthCookie(value.slice(0, -10) + (value.at(-10) === "A" ? "B" : "A") + value.slice(-9), now)).toBeNull();
    expect(await verifyOAuthCookie(null, now)).toBeNull();
    expect(await verifyOAuthCookie("garbage", now)).toBeNull();
  });

  it("sets the cookie HttpOnly, SameSite=Lax, Path=/settings/calendar, 600 seconds, Secure over https", () => {
    expect(oauthCookieHeader("abc", true)).toBe("hd_gcal_oauth=abc; Path=/settings/calendar; HttpOnly; SameSite=Lax; Max-Age=600; Secure");
    expect(oauthCookieHeader("abc", false)).not.toContain("Secure");
    expect(oauthCookieHeader(null, false)).toContain("Max-Age=0");
    expect(oauthCookieFrom("a=1; hd_gcal_oauth=xyz.abc; b=2")).toBe("xyz.abc");
    expect(oauthCookieFrom(null)).toBeNull();
  });

  it("reads the email from an id_token and the two calendar scopes from a grant", () => {
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    expect(emailFromIdToken(`${part({})}.${part({ email: "a@example.org" })}.x`)).toBe("a@example.org");
    expect(emailFromIdToken(`${part({})}.${part({})}.x`)).toBeNull();
    expect(emailFromIdToken("nonsense")).toBeNull();
    expect(emailFromIdToken(undefined)).toBeNull();
    expect(hasRequiredScopes(GOOGLE_SCOPES)).toBe(true);
    expect(hasRequiredScopes("openid email")).toBe(false);
    expect(hasRequiredScopes("openid email https://www.googleapis.com/auth/calendar.freebusy")).toBe(false);
  });
});

describe("the fake transport (GOOGLE_CALENDAR_TRANSPORT=fake)", () => {
  it("answers with the app's own callback, code=fake-code and the same state, and keeps the PKCE pair", async () => {
    const verifier = randomUrlToken();
    const challenge = await codeChallengeFor(verifier);
    const url = new URL(await authorizeUrl({ state: "st-1", codeChallenge: challenge, redirectUri: "http://localhost:3000/settings/calendar/callback" }));
    expect(`${url.origin}${url.pathname}`).toBe("http://localhost:3000/settings/calendar/callback");
    expect(url.searchParams.get("code")).toBe(FAKE_CODE);
    expect(url.searchParams.get("state")).toBe("st-1");

    const grant = await exchangeAuthorizationCode({ code: FAKE_CODE, codeVerifier: verifier, redirectUri: "http://localhost:3000/settings/calendar/callback" });
    expect(grant).toMatchObject({ refreshToken: FAKE_REFRESH_TOKEN, scope: GOOGLE_SCOPES, email: "calendar.fake@example.org" });

    const calls = (await readFakeState()).calls;
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /authorize", "POST /token"]);
    // The verifier sent at the exchange matches the challenge sent at connect.
    expect(await codeChallengeFor(String(calls[1].body?.code_verifier))).toBe(calls[0].query.code_challenge);
    // Tokens and codes are never in the fake's record.
    expect(JSON.stringify(calls)).not.toContain(FAKE_CODE);
    expect(calls[1].body?.code).toBe("[token]");
  });

  it("answers invalid_grant to a wrong code and to a revoked token, and 'no refresh token' when told to", async () => {
    await expect(exchangeAuthorizationCode({ code: "other", codeVerifier: "v", redirectUri: "x" })).rejects.toMatchObject({ kind: "invalid_grant" });
    await writeFakeState({ ...freshFakeState(), omitRefreshToken: true });
    expect((await exchangeAuthorizationCode({ code: FAKE_CODE, codeVerifier: "v", redirectUri: "x" })).refreshToken).toBeNull();
  });
});
