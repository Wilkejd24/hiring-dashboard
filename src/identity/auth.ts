import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as schema from "@/src/core/schema";
import { getDb, type Db } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { signInLinkEmail } from "./email-templates";
import { ensureFirstAdmin } from "./first-admin";

/** Sign-in links last 15 minutes and work once (AD-2, E01-REQ-04). */
export const SIGN_IN_LINK_TTL_SECONDS = 15 * 60;
/** Sessions end after 7 idle days (E01-REQ-06)... */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
/** ...and slide forward at most once an hour while in use. */
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60;

async function findActiveUserByEmail(db: Db, email: string) {
  const [found] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.email, email.trim().toLowerCase()), eq(schema.user.active, true)))
    .limit(1);
  return found ?? null;
}

async function isActiveUser(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return found?.active === true;
}

export function createAuth(db: Db) {
  return betterAuth({
    appName: "Hiring dashboard",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: false },
    user: {
      additionalFields: {
        appRole: { type: "string", required: false, input: false, defaultValue: "interviewer" },
        active: { type: "boolean", required: false, input: false, defaultValue: true },
      },
    },
    session: {
      expiresIn: SESSION_TTL_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    advanced: {
      database: { generateId: () => uuidv7() },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // E01-REQ-07: "at start" means before each link request on Workers.
        if (ctx.path === "/sign-in/magic-link") await ensureFirstAdmin(db);
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // A user switched off after their link was sent gets no session.
          before: async (session) => ((await isActiveUser(db, session.userId)) ? undefined : false),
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
          const found = await findActiveUserByEmail(db, email);
          if (!found) return;
          try {
            await sendEmail(signInLinkEmail(email, url));
          } catch (error) {
            console.error("sign_in_link.send_failed", {
              userId: found.id,
              error: error instanceof Error ? error.message : String(error),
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
