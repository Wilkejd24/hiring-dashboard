// "minimal" leaves out Kysely and its adapter, which a Drizzle database never uses (start-up time).
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { revokeUnprovenAccountAccess } from "better-auth/db";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import type { BetterAuthPlugin } from "better-auth";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { staffUrl } from "@/src/core/addresses";
import { recordAuditEventSafely } from "@/src/core/audit";
import { maskEmail } from "@/src/core/mask";
import * as schema from "@/src/core/schema";
import { getDb, type Db } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { clientAddress } from "@/src/http/client-address";
import { signInEmail } from "./email-templates";
import { SESSION_TTL_SECONDS, SESSION_UPDATE_AGE_SECONDS } from "./session-times";
import { ensureFirstAdmin } from "./first-admin";
import { endSignInRequests, SIGN_IN_REQUEST_COOKIE, startCode, takeCode, type CodeRefusal } from "./sign-in-code";
import { maySendSignInLink } from "./sign-in-limit";
import { errorFields } from "@/src/core/log";

export { SESSION_TTL_SECONDS, SESSION_UPDATE_AGE_SECONDS };
/** Sign-in links, and the code beside each, last 15 minutes and work once (AD-2, E01-REQ-04, story 19.21). */
export const SIGN_IN_LINK_TTL_SECONDS = 15 * 60;

/** The user with this (lowercased) address, active or not, or null. */
async function findUserForLink(db: Db, email: string) {
  const [found] = await db
    .select({ id: schema.user.id, active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.email, email.trim().toLowerCase()))
    .limit(1);
  return found ?? null;
}

/** Where a refused link's redirect points, when it carries `error=` (E01-REQ-17). */
function refusedLinkError(returned: unknown, responseHeaders: Headers | undefined): string | null {
  const fromError = (returned as { headers?: unknown } | null)?.headers;
  let location: string | null = null;
  if (fromError instanceof Headers) location = fromError.get("location");
  else if (fromError && typeof fromError === "object") {
    const raw = (fromError as Record<string, unknown>).location ?? (fromError as Record<string, unknown>).Location;
    location = typeof raw === "string" ? raw : null;
  }
  location ??= responseHeaders?.get("location") ?? null;
  if (!location) return null;
  try {
    return new URL(location, "http://localhost").searchParams.get("error");
  } catch {
    return null;
  }
}

/** Better Auth's redirect error when `session.create.before` refused (already recorded). */
const SESSION_REFUSED_ERROR = "failed_to_create_session";

async function findActiveUser(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return found?.active === true ? found : null;
}

/**
 * Like `findActiveUser`, but waits for a deactivation still holding the row's
 * lock and then reads its committed result (retro A8).
 */
async function isActiveUserAfterPendingChanges(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .for("share");
  return found?.active === true;
}

async function recordInactiveUserRefusal(db: Db, userId: string) {
  await recordAuditEventSafely(db, {
    actorUserId: userId,
    action: "sign_in.refused",
    outcome: "refused",
    recordType: "user",
    recordId: userId,
    details: { reason: "inactive_user" },
  });
}

/** The browser that asked for a code, and only that one, holds this (story 19.21). Never readable by a page's script. */
const requestCookieOptions = () => ({ path: "/", httpOnly: true, sameSite: "lax" as const, secure: staffUrl()?.startsWith("https:") ?? true });

/** How the row `magic-link:…` of a link is named by the plugin (`storeToken: "hashed"`). */
async function linkIdentifier(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return `magic-link:${Buffer.from(digest).toString("base64url")}`;
}

const CODE_PATH = "/sign-in/code";

/** What the code form is told. Refusals over a limit are warned about, not recorded, so nobody can fill the permanent log. */
async function recordRefusedCode(db: Db, refusal: CodeRefusal, email: string | null) {
  if (refusal === "limit_email" || refusal === "limit_address") {
    console.warn("sign_in_code.rate_limited", { limit: refusal });
    return;
  }
  const found = email ? await findUserForLink(db, email) : null;
  await recordAuditEventSafely(db, {
    actorUserId: null,
    action: "sign_in.refused",
    outcome: "refused",
    recordType: "user",
    ...(found ? { recordId: found.id } : {}),
    details: { reason: "code_refused", error: refusal, ...(!found && email ? { email: maskEmail(email) } : {}) },
  });
}

/**
 * Signing in with the emailed code (story 19.21). For the sign-in form's server action only: `SERVER_ONLY` keeps it off
 * Better Auth's router, and `auth-routes.ts` does not list it. Better Auth's own code plugin is not used: its codes
 * have no tie to the browser that asked or to the emailed link. After `takeCode`, the steps are the link's.
 */
const signInCode = (db: Db) =>
  ({
    id: "sign-in-code",
    endpoints: {
      signInCode: createAuthEndpoint(
        CODE_PATH,
        { method: "POST", requireHeaders: true, body: z.object({ code: z.string().regex(/^\d{6}$/) }), metadata: { SERVER_ONLY: true } },
        async (ctx): Promise<{ ok: true } | { ok: false; reason: CodeRefusal | "not_allowed" }> => {
          const taken = await takeCode(db, {
            cookie: ctx.getCookie(SIGN_IN_REQUEST_COOKIE) ?? null,
            code: ctx.body.code,
            ip: ctx.headers ? clientAddress(ctx.headers) : null,
            secret: ctx.context.secret,
          });
          if (!taken.ok) {
            await recordRefusedCode(db, taken.reason, taken.email);
            return { ok: false, reason: taken.reason };
          }
          let user = (await ctx.context.internalAdapter.findUserByEmail(taken.email))?.user ?? null;
          // As for the link: the first proof that the address is theirs.
          if (user && !user.emailVerified) user = await revokeUnprovenAccountAccess(ctx, user.id);
          // Someone turned off since asking gets no session; the session hook below refuses and records it.
          const session = user ? await ctx.context.internalAdapter.createSession(user.id) : null;
          if (!user || !session) return { ok: false, reason: "not_allowed" };
          await setSessionCookie(ctx, { session, user });
          return { ok: true };
        },
      ),
    },
  }) satisfies BetterAuthPlugin;

/** `rateLimit` is for tests; left out, Better Auth limits in production only. */
export function createAuth(db: Db, { rateLimit }: { rateLimit?: { enabled: boolean } } = {}) {
  return betterAuth({
    appName: "Hiring dashboard",
    // Sign-in lives on the staff address; it is also the one origin Better Auth trusts.
    baseURL: staffUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: false },
    rateLimit,
    user: {
      additionalFields: {
        // No default: an insert that forgets the role must fail, not grant hiring access (story 19.1).
        appRole: { type: "string", required: false, input: false },
        active: { type: "boolean", required: false, input: false, defaultValue: true },
        financeAccess: { type: "boolean", required: false, input: false, defaultValue: false },
        communicationsAccess: { type: "boolean", required: false, input: false, defaultValue: false },
        onboardingLevel: { type: "string", required: false, input: false },
        receiptsLevel: { type: "string", required: false, input: false },
        communicationsLevel: { type: "string", required: false, input: false },
      },
    },
    session: {
      expiresIn: SESSION_TTL_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    advanced: {
      database: { generateId: () => uuidv7() },
      // The limit is per address, and the only header to trust for it is the one Cloudflare sets (as in
      // src/http/client-address.ts). A visitor can send any `x-forwarded-for`.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // E01-REQ-07: "at start" means before each link request on Workers.
        if (ctx.path !== "/sign-in/magic-link") return;
        await ensureFirstAdmin(db);
        // Here, so the form and the /api/auth endpoint are both held to it. Over a limit: the usual answer,
        // and nothing else happens (no token, no email, no audit row).
        const email = (ctx.body as { email?: unknown } | undefined)?.email;
        if (typeof email === "string" && !(await maySendSignInLink(db, email, ctx.headers ?? ctx.request?.headers))) {
          return ctx.json({ status: true });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        // E01-REQ-17: a reused, expired or otherwise refused link. An inactive
        // user's refusal is recorded by the session hook instead.
        if (ctx.path !== "/magic-link/verify") return;
        try {
          const error = refusedLinkError(ctx.context.returned, ctx.context.responseHeaders);
          if (!error || error === SESSION_REFUSED_ERROR) return;
          await recordAuditEventSafely(db, {
            actorUserId: null,
            action: "sign_in.refused",
            outcome: "refused",
            recordType: "user",
            details: { reason: "link_refused", error },
          });
        } catch (error) {
          console.error("audit_event.write_failed", {
            action: "sign_in.refused",
            ...errorFields(error),
          });
        }
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // A user switched off after their link was sent gets no session.
          before: async (session) => {
            const found = await findActiveUser(db, session.userId);
            if (found) {
              // Signing in, by code or link, ends the person's other requests too. If that fails there is no session.
              await db.transaction((tx) => endSignInRequests(tx, found.email));
              // The app has no use for the address, so the session row does not keep it.
              return { data: { ipAddress: null } };
            }
            await recordInactiveUserRefusal(db, session.userId);
            return false;
          },
          // Runs after the session row is committed. A deactivation that
          // committed after `before` passed (its session delete could miss
          // this row) is caught here: the session is deleted again (retro A8).
          // E01-REQ-17: otherwise one event per successful sign-in.
          after: async (session, ctx) => {
            if (!(await isActiveUserAfterPendingChanges(db, session.userId))) {
              await db.delete(schema.session).where(eq(schema.session.id, session.id));
              await recordInactiveUserRefusal(db, session.userId);
              return;
            }
            await recordAuditEventSafely(db, {
              actorUserId: session.userId,
              action: "sign_in.succeeded",
              outcome: "allowed",
              recordType: "user",
              recordId: session.userId,
              details: { method: ctx?.path === CODE_PATH ? "code" : "magic_link" },
            });
            // Signed in: the sign-in page has no code to ask this browser for any more.
            if (ctx?.getCookie(SIGN_IN_REQUEST_COOKIE)) ctx.setCookie(SIGN_IN_REQUEST_COOKIE, "", { ...requestCookieOptions(), maxAge: 0 });
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_TTL_SECONDS,
        storeToken: "hashed",
        disableSignUp: true,
        // E01-REQ-02/03: unknown or inactive addresses return the same response
        // and get no email. A send failure is logged, not shown (E01-REQ-01).
        sendMagicLink: async ({ email, url, token }, ctx) => {
          if (!ctx) throw new Error("A sign-in link is only made for a request.");
          // Story 19.21. Before the address is looked up, so the rows and the cookie are the same for every address.
          const started = await startCode(db, {
            email,
            cookie: ctx.getCookie(SIGN_IN_REQUEST_COOKIE) ?? null,
            link: await linkIdentifier(token),
            secret: ctx.context.secret,
            expiresAt: new Date(Date.now() + SIGN_IN_LINK_TTL_SECONDS * 1000),
          });
          ctx.setCookie(SIGN_IN_REQUEST_COOKIE, started.cookie, { ...requestCookieOptions(), maxAge: SIGN_IN_LINK_TTL_SECONDS });
          const found = await findUserForLink(db, email);
          if (!found?.active) {
            // E01-REQ-17: recorded, but the answer stays the same (E01-REQ-02/03).
            // A deactivated user's attempt is recorded on that user's record (retro A9).
            // Nobody is signed in and anyone can type the address, so no actor.
            await recordAuditEventSafely(
              db,
              found
                ? {
                    actorUserId: null,
                    action: "sign_in.refused",
                    outcome: "refused",
                    recordType: "user",
                    recordId: found.id,
                    details: { reason: "inactive_user" },
                  }
                : {
                    actorUserId: null,
                    action: "sign_in.refused",
                    outcome: "refused",
                    recordType: "user",
                    // Masked: the audit log is permanent (retro A11).
                    details: { reason: "unknown_or_inactive_email", email: maskEmail(email) },
                  },
            );
            return;
          }
          try {
            await sendEmail(signInEmail(email, started.code, url));
          } catch (error) {
            console.error("sign_in_link.send_failed", {
              userId: found.id,
              ...errorFields(error),
            });
          }
        },
      }),
      signInCode(db),
      nextCookies(), // must stay last
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const authByDb = new WeakMap<Db, Auth>();

/** The auth instance for the current request's database client. */
export function getAuth(): Auth {
  const db = getDb();
  let auth = authByDb.get(db);
  if (!auth) {
    auth = createAuth(db);
    authByDb.set(db, auth);
  }
  return auth;
}
