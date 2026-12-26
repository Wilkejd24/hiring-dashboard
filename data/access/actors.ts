/** Who can be acting: signed-in staff, a system job, the public, an applicant or a share link holder. */

import { type Access } from "@/data/identity/permissions";
import type { StaffSession } from "@/data/identity/session";

/** A signed-in staff user. Built fresh on every request from the user row (E01-REQ-09). */
export type UserActor = {
  kind: "user";
  userId: string;
  name: string;
  email: string;
} & Access;

/**
 * A job with no signed-in user (AD-17): text extraction, E04's automatic
 * sends through Comms (E05 AD-25), E06's daily purge (story 6.7). It holds
 * no permission, so `withAccess` refuses it; its events are written by
 * `recordSystemEvent` with no user and `details.actor: "system"`.
 */
export type SystemActor = { kind: "system"; job: "text_extraction" | "comms" | "intake_prune" | "applicant_link" | "purge" | "onboarding_reminders" | "posts_write" };

/**
 * Someone not signed in using the public application form (AD-E4-1). It
 * holds no permission, so `withAccess` refuses it; its events are written by
 * `withPublicIntake` (data/access/public.ts) with no user and `details.actor: "public"`.
 */
export type PublicActor = { kind: "public" };

/**
 * An applicant holding a working personal link (AD-E4-1, AD-E4-2), scoped to
 * that one application: every applicant read takes `applicationId` from here,
 * never from the request (INV-8). It holds no permission, so `withAccess`
 * refuses it; its events are written by `withApplicantAccess`
 * (data/access/applicant.ts) with no user and `details.actor: "applicant"`.
 */
export type ApplicantActor = { kind: "applicant"; applicationId: string; linkId: string };

/**
 * A share link holder (story 3.3, AD-25): someone not signed in who opened a
 * share link and gave a name. Built only from a verified viewer cookie. It
 * holds no permission, so `withAccess` refuses it; it acts only through
 * `withLinkAccess`, which re-reads the link on every request.
 */
export type LinkActor = { kind: "link"; shareLinkId: string; viewerId: string };

/** Who is acting. */
export type Actor = UserActor | SystemActor | PublicActor | ApplicantActor | LinkActor;

export const TEXT_EXTRACTION_ACTOR: SystemActor = { kind: "system", job: "text_extraction" };
export const INTAKE_PRUNE_ACTOR: SystemActor = { kind: "system", job: "intake_prune" };
export const PUBLIC_ACTOR: PublicActor = { kind: "public" };
/** Story 4.2: the emails that carry a personal link (link again, step sends, the acknowledgment of story 4.5) through Comms. */
export const APPLICANT_LINK_ACTOR: SystemActor = { kind: "system", job: "applicant_link" };
/** E04's automatic sends through Comms (`queueSystemMessageTx`). */
export const COMMS_ACTOR: SystemActor = { kind: "system", job: "comms" };
/** The 15-minute tick's writing of job posts (data/access/role-posts.ts). */
export const POSTS_WRITE_ACTOR: SystemActor = { kind: "system", job: "posts_write" };
/** Story 6.7: the daily purge (E06-REQ-11..15a). */
export const RETENTION_JOB_ACTOR: SystemActor = { kind: "system", job: "purge" };

export function actorFromSession(session: StaffSession): UserActor {
  return {
    kind: "user",
    userId: session.userId,
    name: session.name,
    email: session.email,
    appRole: session.appRole,
    onboardingLevel: session.onboardingLevel,
    receiptsLevel: session.receiptsLevel,
    communicationsLevel: session.communicationsLevel,
    financeAccess: session.financeAccess,
    communicationsAccess: session.communicationsAccess,
  };
}
