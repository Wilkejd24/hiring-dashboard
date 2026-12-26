// The Better Auth endpoint that signs someone in with the emailed code.

import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { revokeUnprovenAccountAccess } from "better-auth/db";
import type { BetterAuthPlugin } from "better-auth";
import * as z from "zod";
import { recordAuditEventSafely } from "@/data/core/audit";
import { maskEmail } from "@/data/core/mask";
import { type Db } from "@/data/platform/db";
import { clientAddress } from "@/data/http/client-address";
import { SIGN_IN_REQUEST_COOKIE, takeCode, type CodeRefusal } from "./sign-in-code";
import { findUserForLink } from "./sign-in-users";

export const CODE_PATH = "/sign-in/code";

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
export const signInCode = (db: Db) =>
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
