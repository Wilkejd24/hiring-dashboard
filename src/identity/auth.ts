// "minimal" leaves out Kysely and its adapter, which a Drizzle database never uses (start-up time).
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { staffUrl } from "@/src/core/addresses";
import { recordAuditEventSafely } from "@/src/core/audit";
import { maskEmail } from "@/src/core/mask";
import * as schema from "@/src/core/schema";
import { getDb, type Db } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { signInLinkEmail } from "./email-templates";
import { SESSION_TTL_SECONDS, SESSION_UPDATE_AGE_SECONDS } from "./session-times";
import { ensureFirstAdmin } from "./first-admin";
import { maySendSignInLink } from "./sign-in-limit";
import { errorFields } from "@/src/core/log";

export { SESSION_TTL_SECONDS, SESSION_UPDATE_AGE_SECONDS };
/** Sign-in links last 15 minutes and work once (AD-2, E01-REQ-04). */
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

async function isActiveUser(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return found?.active === true;
}

/**
 * Like `isActiveUser`, but waits for a deactivation still holding the row's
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
            // The app has no use for the address, so the session row does not keep it.
            if (await isActiveUser(db, session.userId)) return { data: { ipAddress: null } };
            await recordInactiveUserRefusal(db, session.userId);
            return false;
          },
          // Runs after the session row is committed. A deactivation that
          // committed after `before` passed (its session delete could miss
          // this row) is caught here: the session is deleted again (retro A8).
          // E01-REQ-17: otherwise one event per successful sign-in.
          after: async (session) => {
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
              details: { method: "magic_link" },
            });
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
        sendMagicLink: async ({ email, url }) => {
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
            await sendEmail(signInLinkEmail(email, url));
          } catch (error) {
            console.error("sign_in_link.send_failed", {
              userId: found.id,
              ...errorFields(error),
            });
          }
        },
      }),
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
