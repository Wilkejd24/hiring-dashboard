// Sends someone to Google to connect a calendar, and trades or revokes what comes back.

import { transport, withRetry } from "./retrying-transport";
import { emailFromIdToken } from "./oauth-handshake";

/** The URL to send the browser to, with the ten parameters of E14-REQ-02. */
export function authorizeUrl(params: { state: string; codeChallenge: string; redirectUri: string; self?: boolean }): Promise<string> {
  return transport().authorizeUrl(params);
}

export type Authorization = { refreshToken: string | null; accessToken: string; scope: string; email: string | null };

/** E14-REQ-03: the code for tokens. The caller stores only the refresh token, and never logs any of it. */
export async function exchangeAuthorizationCode(params: { code: string; codeVerifier: string; redirectUri: string }): Promise<Authorization> {
  const grant = await withRetry(() => transport().exchangeCode(params));
  return { refreshToken: grant.refreshToken ?? null, accessToken: grant.accessToken, scope: grant.scope, email: emailFromIdToken(grant.idToken) };
}

/** E14-REQ-05: revokes a token at Google (the refresh token on Disconnect). */
export async function revoke(token: string): Promise<void> {
  await withRetry(() => transport().revoke(token));
}
