import { getAuth, type Auth } from "./auth";

/**
 * The only Better Auth endpoints the browser may reach (E01-REQ-11, retro A4).
 * Default closed: Better Auth mounts many more (`/update-user`, `/delete-user`,
 * `/change-email`, ...), and an upgrade can add new ones. A feature that needs
 * another endpoint over HTTP adds it here, with a test.
 *
 * Server actions call `auth.api.*` directly, not over HTTP, so they are not
 * affected by this list.
 */
export const AUTH_BASE_PATH = "/api/auth";

export const ALLOWED_AUTH_ROUTES: readonly { method: string; path: string }[] = [
  { method: "POST", path: "/sign-in/magic-link" },
  { method: "GET", path: "/magic-link/verify" },
  { method: "GET", path: "/get-session" }, // SessionKeepAlive (E01-REQ-06)
  { method: "POST", path: "/sign-out" },
];

/** True when this method and path (after `/api/auth`) is on the allow-list. */
export function isAllowedAuthRoute(method: string, pathname: string): boolean {
  if (!pathname.startsWith(`${AUTH_BASE_PATH}/`)) return false;
  const path = pathname.slice(AUTH_BASE_PATH.length);
  const upper = method.toUpperCase();
  return ALLOWED_AUTH_ROUTES.some((r) => r.method === upper && r.path === path);
}

/** Passes an allowed auth request to Better Auth; refuses every other with 403. */
export async function handleAuthRequest(request: Request, auth: Auth = getAuth()): Promise<Response> {
  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    pathname = "";
  }
  if (!isAllowedAuthRoute(request.method, pathname)) {
    return Response.json({ code: "forbidden" }, { status: 403 });
  }
  return auth.handler(request);
}
