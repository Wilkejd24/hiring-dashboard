import { emailSchema as emailAddressSchema } from "@/src/core/email";
import { locationText } from "@/src/comms/interview-emails/event-words";
import { and, asc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/src/core/audit";
import { NotPermittedError } from "@/src/core/errors";
import { auditEvent, user } from "@/src/core/schema";
import { buildPublishIcs } from "@/src/comms/ics-publish";
import * as hiringSchema from "@/src/hiring/schema";
import {
  applicantViewTx,
  dropLinkTx,
  endOlderLinksTx,
  lockOpenedLinkTx,
  findLinkTx,
  hashToken,
  isTokenShaped,
  issueLinkTx,
  linkState,
  liveApplicationsOfEmailTx,
  type ApplicantView,
  type FoundLink,
  type LinkRefusal,
} from "@/src/hiring/applicant-links";
import { applicantStepsTx, type ApplicantStep } from "@/src/hiring/step-views";
import { applyKeys, checkLinkAgainRateTx, countRefusalTx, linkAgainKeys, RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR } from "@/src/hiring/intake-rate-limits";
import { runAfterResponse } from "@/src/http/after-response";
import { CHURCH_NAME } from "@/src/comms/automatic-emails/fields"; import { renderAutoEmail } from "@/src/comms/automatic-emails/render";
import { automaticTemplateTx } from "@/src/comms/automatic-templates";
import { getDb, type Db, type Tx } from "@/src/platform/db";
import { APPLICANT_LINK_ACTOR, PUBLIC_ACTOR, type ApplicantActor } from "./index";
import { queueSystemMessageTx, type QueuedSystemMessage } from "./messages";

/**
 * The applicant gate (AD-E4-1, AD-E4-2, story 4.2): the personal link, the
 * applicant's own page and "Email me my link again". `withAccess` refuses the
 * applicant actor; this module is the only way it acts. Every applicant read
 * takes the application id from the link, never from the request (INV-8).
 * Every link issue, refusal and page view is recorded (INV-9) with ids, enum
 * values and counts only: never a token, email or name (AD-15, E04-REQ-40).
 * The raw token is never stored, logged, audited or kept in a message.
 */

import { firstDayIcs, welcomeViewTx, type WelcomeView } from "@/src/hiring/hire-page";
export type { ApplicantStep, ApplicantView, LinkRefusal, WelcomeView };

/** The cookie that carries the token on `/my` (AD-E4-2). */
export const APPLICANT_COOKIE = "hd_applicant";
/** 30 days, in seconds. */
export const APPLICANT_COOKIE_MAX_AGE = 2_592_000;

export const LINK_EMAIL_SUBJECT = "Your application link";
export const LINK_PERSONAL_NOTE = "This link is personal. Don't forward it.";
/** E04-REQ-19: the one answer to "Email me my link again", whether or not the email is known. */
export const LINK_AGAIN_CONFIRMATION = "If that email has an application with us, we've sent a new link to it. Check your email.";
export const LINK_AGAIN_INVALID_EMAIL = "Enter the email address you applied with.";

/** Why an issued link was sent (`applicant_link.issued` details.reason). */
export type LinkIssueReason = "link_again" | "acknowledgment" | "repeat_application" | "step_sent" | "welcome" | "welcome_reminder" | "interview" | "interview_copy";

/**
 * Which email carries a new link: the plain link email (default), a step
 * email (story 4.3, kind `step_sent`) or the acknowledgment (story 4.5, kind
 * `acknowledgment`). `actor` is who `applicant_link.issued` names: the public
 * for link again and applications, the system for staff sends.
 */
export type LinkEmail = {
  kind: "applicant_link" | "step_sent" | "acknowledgment" | "welcome" | "welcome_reminder" | "interview";
  subject: string;
  body: (url: string) => string;
  actor: "public" | "system";
  /** Epic 14: Reply-To for this send (the scheduler's address on an interview offer), in place of EMAIL_REPLY_TO. */
  replyTo?: string | null;
};

/** The app's public URL (`BETTER_AUTH_URL`, no trailing slash), or null when unset or not a URL. */
function linkBaseUrl(): string | null {
  const base = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  try {
    new URL(base);
    return base;
  } catch {
    return null;
  }
}

/** The address a personal link opens: `BETTER_AUTH_URL` + `/my/open/<token>`. Throws when BETTER_AUTH_URL is unset. */
export function applicantLinkUrl(token: string): string {
  const base = linkBaseUrl();
  if (!base) throw new Error("BETTER_AUTH_URL is not set.");
  return `${base}/my/open/${token}`;
}

/** `Secure` when the app's configured URL is https (decided from BETTER_AUTH_URL, not the request, which can be http behind a proxy). */
function cookieSecure(): boolean {
  const base = linkBaseUrl();
  return base !== null && new URL(base).protocol === "https:";
}

/** The `Set-Cookie` value that stores a working token on `/my` (AD-E4-2). */
export function applicantCookie(token: string): string {
  return [`${APPLICANT_COOKIE}=${token}`, "HttpOnly", ...(cookieSecure() ? ["Secure"] : []), "SameSite=Lax", "Path=/my", `Max-Age=${APPLICANT_COOKIE_MAX_AGE}`].join("; ");
}

/** The `Set-Cookie` value that removes the applicant cookie. */
export function clearedApplicantCookie(): string {
  return [`${APPLICANT_COOKIE}=`, "HttpOnly", ...(cookieSecure() ? ["Secure"] : []), "SameSite=Lax", "Path=/my", "Max-Age=0"].join("; ");
}

/** The link email's plain-text body: the role, the link and the personal note. */
export function linkEmailBody(roleTitle: string, url: string, template?: { subject: string; body: string } | null): string {
  return renderAutoEmail("application_link", template, { role: roleTitle, church_name: CHURCH_NAME, applicant_link: url }).body;
}

/**
 * E04-REQ-10, 19 (AD-E4-2, AD-E4-5): in the caller's transaction, issues a new
 * link for the application (ending no other: the applicant's working link
 * keeps working until they open the new one), queues the email through
 * Epic 5's comms (kind `applicant_link`, the token redacted in the stored
 * copy) and records `applicant_link.issued`. The caller runs the returned
 * `send()` after its transaction commits. When nothing could be queued (the
 * person has no email address) the new link is removed again and null is
 * returned, as it is for an unknown application. The link is stamped with
 * the time it is inserted, never a request's start time, so a link issued
 * later is always newer (E04-REQ-18: opening it ends the older ones).
 */
export async function emailLinkTx(
  tx: Tx,
  target: { applicationId: string; roleTitle: string },
  reason: LinkIssueReason,
  email?: LinkEmail,
): Promise<{ linkId: string; queued: QueuedSystemMessage } | null> {
  const issued = await issueLinkTx(tx, target.applicationId);
  if (!issued) return null;
  const url = applicantLinkUrl(issued.token);
  // The plain link email's wording is editable (Settings → Automatic emails); a step or other email passes its own.
  const linkTemplate = email ? null : await automaticTemplateTx(tx, "application_link");
  const queued = await queueSystemMessageTx(tx, APPLICANT_LINK_ACTOR, {
    applicationId: target.applicationId,
    kind: email?.kind ?? "applicant_link",
    subject: email?.subject ?? renderAutoEmail("application_link", linkTemplate, { role: target.roleTitle, church_name: CHURCH_NAME, applicant_link: url }).subject,
    body: email ? email.body(url) : linkEmailBody(target.roleTitle, url, linkTemplate),
    redact: [issued.token],
    ...(email?.replyTo !== undefined ? { replyTo: email.replyTo } : {}),
  });
  if (!queued) {
    await dropLinkTx(tx, issued.linkId);
    return null;
  }
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: "applicant_link.issued",
    outcome: "allowed",
    recordType: "application",
    recordId: target.applicationId,
    details: { applicationId: target.applicationId, linkId: issued.linkId, reason, messageId: queued.messageId, actor: email?.actor ?? PUBLIC_ACTOR.kind },
  });
  return { linkId: issued.linkId, queued };
}

/** True when BETTER_AUTH_URL is usable for link emails; otherwise logs `applicant_link.misconfigured` (no values). */
export function canEmailLinks(): boolean {
  if (linkBaseUrl()) return true;
  console.error("applicant_link.misconfigured", { missing: "BETTER_AUTH_URL" });
  return false;
}

/** Sends each queued link email after the response (AD-E4-5); a failed send shows on the staff Messages card. */
export function sendAfterResponse(queued: (QueuedSystemMessage | null)[]): void {
  for (const q of queued) if (q) runAfterResponse(() => q.send());
}

/**
 * Writes one refusal event from someone not signed in, at most
 * RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR an hour per network address (the
 * same counter as the application form's refusals), so random tokens or
 * floods cannot grow the permanent audit log without bound. A request with no
 * address is always recorded.
 */
export async function recordCappedRefusal(
  ip: string | null,
  event: { action: string; recordType: string; recordId: string | null; details: Record<string, unknown> },
  now: Date,
  db: Db = getDb(),
) {
  const { address } = await applyKeys(ip, null, "");
  await db.transaction(async (tx) => {
    if (address && (await countRefusalTx(tx, address, now)) > RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR) return;
    await recordAuditEvent(tx, { actorUserId: null, outcome: "refused", ...event });
  });
}

export type ApplicantAccess<T> =
  | { ok: true; value: T; actor: ApplicantActor }
  | { ok: false; rule: LinkRefusal; denied?: undefined }
  /** A working link, refused by a domain rule (AD-20): `run` threw NotPermittedError; recorded with `rule`. */
  | { ok: false; rule: string; denied: { message: string } };

export type ApplicantRequest<T> = {
  /** Audit event name, `noun.verb`. */
  action: string;
  /** Extra details for the allowed event: ids, enum values and counts only. */
  details?: (result: NonNullable<T>) => Record<string, unknown>;
  /**
   * Record the allowed event at most once an hour per link (page views and
   * opens repeat often, email scanners open links too), so the permanent
   * audit log cannot grow without bound.
   */
  oncePerHourPerLink?: boolean;
};

const HOUR_MS = 60 * 60 * 1000;

/** True when `action` was already recorded as allowed for this link in the last hour. */
async function recordedWithinHourTx(tx: Tx, action: string, actor: ApplicantActor, now: Date): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditEvent.id })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.recordId, actor.applicationId),
        eq(auditEvent.action, action),
        eq(auditEvent.outcome, "allowed"),
        gte(auditEvent.occurredAt, new Date(now.getTime() - HOUR_MS)),
        sql`${auditEvent.details}->>'linkId' = ${actor.linkId}`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

type Context = { ip: string | null; now?: Date };

/**
 * AD-E4-1: hashes the token, loads its link in the transaction and either
 * refuses (records `applicant_link.refused` with `rule` `unknown`, `replaced`
 * or `expired`, capped per address; `run` never runs) or runs `run` with an
 * actor scoped to that one application and records `action` in the same
 * transaction (no user, `details.actor: "applicant"`, the application and
 * link ids). `run` returning null or undefined records nothing. `run`
 * throwing NotPermittedError (AD-20) rolls back and records `action` as
 * refused with the rule; other errors are thrown.
 */
export async function withApplicantAccess<T>(
  token: string,
  request: ApplicantRequest<NoInfer<T>>,
  run: (tx: Tx, actor: ApplicantActor) => Promise<T>,
  context: Context,
  db: Db = getDb(),
): Promise<ApplicantAccess<T>> {
  const now = context.now ?? new Date();
  let seen: ApplicantActor | null = null;
  let outcome: { ok: true; value: T; actor: ApplicantActor } | { ok: false; rule: LinkRefusal; link: FoundLink | null };
  try {
    outcome = await db.transaction(async (tx): Promise<{ ok: true; value: T; actor: ApplicantActor } | { ok: false; rule: LinkRefusal; link: FoundLink | null }> => {
      const link = isTokenShaped(token) ? await findLinkTx(tx, await hashToken(token)) : null;
      const state = linkState(link, now);
      if (state !== "ok" || !link) return { ok: false, rule: state === "ok" ? "unknown" : state, link };
      const actor: ApplicantActor = { kind: "applicant", applicationId: link.applicationId, linkId: link.linkId };
      seen = actor;
      const value = await run(tx, actor);
      const skip = request.oncePerHourPerLink && (await recordedWithinHourTx(tx, request.action, actor, now));
      if (value !== null && value !== undefined && !skip) {
        await recordAuditEvent(tx, {
          actorUserId: null,
          action: request.action,
          outcome: "allowed",
          recordType: "application",
          recordId: actor.applicationId,
          details: { ...(request.details?.(value) ?? {}), applicationId: actor.applicationId, linkId: actor.linkId, actor: "applicant" },
        });
      }
      return { ok: true, value, actor };
    });
  } catch (error) {
    const actor = seen as ApplicantActor | null;
    if (!(error instanceof NotPermittedError) || !actor) throw error;
    // AD-20: rolled back; the refusal is recorded with its rule (capped per address like other applicant refusals).
    await recordCappedRefusal(
      context.ip,
      {
        action: request.action,
        recordType: "application",
        recordId: actor.applicationId,
        details: { rule: error.rule, applicationId: actor.applicationId, linkId: actor.linkId, actor: "applicant" },
      },
      now,
      db,
    );
    return { ok: false, rule: error.rule, denied: { message: error.message } };
  }
  if (outcome.ok) return outcome;
  const { rule } = outcome;
  const link = "link" in outcome ? outcome.link : null;
  await recordCappedRefusal(
    context.ip,
    {
      action: "applicant_link.refused",
      recordType: "application",
      recordId: link?.applicationId ?? null,
      details: { rule, ...(link ? { applicationId: link.applicationId, linkId: link.linkId } : {}), actor: "applicant" },
    },
    now,
    db,
  );
  return { ok: false, rule };
}

/**
 * E04-REQ-17, 18: `GET /my/open/<token>`. True when the link works: the
 * application's links issued before this one are ended in the same
 * transaction (forwarded and older links die once a newer one is used; a
 * newer link keeps working when an older one is opened) and `applicant_link.opened`
 * is recorded (once an hour per link, with how many links were ended); the
 * route then sets the cookie and redirects to `/my`. False when refused
 * (recorded); the route redirects to `/my/expired`.
 */
export async function openApplicantLink(token: string, context: Context): Promise<boolean> {
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ ended: number; stale: boolean }>(
    token,
    { action: "applicant_link.opened", details: (r) => ({ endedLinkCount: r.ended }), oncePerHourPerLink: true },
    async (tx, actor) => {
      // Re-checked under the links' lock: a newer link opened at the same moment may have ended this one.
      const opened = await lockOpenedLinkTx(tx, actor.applicationId, actor.linkId);
      return { ended: await endOlderLinksTx(tx, actor.applicationId, actor.linkId, now), stale: !opened || opened.replacedAt !== null };
    },
    { ...context, now },
  );
  return result.ok && !result.value.stale;
}

/**
 * Story 14.4 (E14-REQ-33): one interview the applicant sees. No address, event id or other
 * application's interview (INV-8); the interviewers are first names only.
 */
export type ApplicantInterview = {
  id: string;
  title: string;
  /** The interview type's name when it was booked, or null. */
  typeName: string | null;
  status: "scheduled" | "cancelled";
  startsAt: Date;
  lengthMinutes: number;
  placeKind: "meet" | "in_person" | "phone" | "video";
  place: string | null;
  meetUrl: string | null;
  interviewers: string[];
  note: string | null;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * E14-REQ-33: each Scheduled interview of the application that has not ended and each one cancelled in
 * the last 7 days, soonest first. Read from `applicationId` only (the link's own).
 */
export async function applicantInterviewsTx(tx: Tx, applicationId: string, now: Date): Promise<ApplicantInterview[]> {
  const i = hiringSchema.interview;
  const rows = await tx
    .select({
      id: i.id,
      title: i.title,
      typeName: i.typeName,
      status: i.status,
      startsAt: i.startsAt,
      lengthMinutes: i.lengthMinutes,
      placeKind: i.placeKind,
      place: i.place,
      meetUrl: i.meetUrl,
      note: i.note,
      cancelledAt: i.cancelledAt,
    })
    .from(i)
    .innerJoin(hiringSchema.application, eq(hiringSchema.application.id, i.applicationId))
    .where(
      and(
        eq(i.applicationId, applicationId),
        isNull(hiringSchema.application.outcome),
        isNotNull(i.startsAt),
        // Parenthesised: the `or` must stay inside the application's own filter (INV-8).
        sql`((${i.status} = 'scheduled' and ${i.startsAt} + ${i.lengthMinutes} * interval '1 minute' > ${now.toISOString()}::timestamptz)
          or (${i.status} = 'cancelled' and ${i.cancelledAt} > ${new Date(now.getTime() - WEEK_MS).toISOString()}::timestamptz))`,
      ),
    )
    .orderBy(asc(i.startsAt), asc(i.id));
  if (rows.length === 0) return [];
  const people = await tx
    .select({ interviewId: hiringSchema.interviewInterviewer.interviewId, name: user.name })
    .from(hiringSchema.interviewInterviewer)
    .innerJoin(user, eq(user.id, hiringSchema.interviewInterviewer.userId))
    .where(inArray(hiringSchema.interviewInterviewer.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  return rows.flatMap((r) =>
    r.startsAt && (r.status === "scheduled" || r.status === "cancelled")
      ? [
          {
            id: r.id,
            title: r.title,
            typeName: r.typeName,
            status: r.status,
            startsAt: r.startsAt,
            lengthMinutes: r.lengthMinutes,
            placeKind: r.placeKind,
            // Re-checked here: a video link must be https whatever wrote it.
            place: r.placeKind === "video" && !(r.place ?? "").startsWith("https://") ? null : r.place,
            meetUrl: r.meetUrl,
            interviewers: people.filter((p) => p.interviewId === r.id).map((p) => p.name.trim().split(/\s+/)[0]).filter(Boolean),
            note: r.note,
          },
        ]
      : [],
  );
}

/** The applicant's page: their application's view, its id (the link's own, for the device's draft keys), its steps (story 4.3) and its interviews (story 14.4). */
export type ApplicantPageView = ApplicantView & { applicationId: string; steps: ApplicantStep[]; welcome: WelcomeView | null; interviews: ApplicantInterview[] };

export type ApplicantPage = { state: "ok"; view: ApplicantPageView } | { state: "none" } | { state: "refused"; rule: LinkRefusal };

/**
 * E04-REQ-17, 20: the applicant's own page from the cookie's token. No token:
 * `none` (nothing recorded). A refused token: `refused` (recorded). Otherwise
 * that one application's view, recorded as `applicant_page.viewed`.
 */
export async function getApplicantPage(token: string | null | undefined, context: Context): Promise<ApplicantPage> {
  if (!token) return { state: "none" };
  const result = await withApplicantAccess<ApplicantPageView | null>(
    token,
    {
      action: "applicant_page.viewed",
      details: (v) => ({ documentCount: v.documents.length, closed: v.closed, stepCount: v.steps.length, welcome: v.welcome !== null, interviewCount: v.interviews.length }),
      oncePerHourPerLink: true,
    },
    async (tx, actor) => {
      const view = await applicantViewTx(tx, actor.applicationId);
      return view
        ? {
            ...view,
            applicationId: actor.applicationId,
            steps: await applicantStepsTx(tx, actor.applicationId),
            welcome: await welcomeViewTx(tx, actor.applicationId, { now: context.now }),
            interviews: await applicantInterviewsTx(tx, actor.applicationId, context.now ?? new Date()),
          }
        : null;
    },
    context,
  );
  if (!result.ok) return { state: "refused", rule: result.denied ? "unknown" : result.rule };
  if (!result.value) {
    await recordCappedRefusal(
      context.ip,
      {
        action: "applicant_link.refused",
        recordType: "application",
        recordId: result.actor.applicationId,
        details: { rule: "unknown", applicationId: result.actor.applicationId, linkId: result.actor.linkId, actor: "applicant" },
      },
      context.now ?? new Date(),
    );
    return { state: "refused", rule: "unknown" };
  }
  return { state: "ok", view: result.value };
}

const INTERVIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type InterviewIcs = { state: "ok"; filename: string; text: string } | { state: "not_found" } | { state: "refused" };

/**
 * E14-REQ-33: "Add to calendar". The `.ics` of one Scheduled interview of the cookie's application. The
 * interview must be the link's own application's and Scheduled (otherwise `not_found`); a link that no
 * longer works is `refused`. Recorded as `interview.ics_downloaded` (interview id, once an hour per link).
 */
export async function getInterviewIcs(token: string | null | undefined, interviewId: string, context: Context): Promise<InterviewIcs> {
  if (!token) return { state: "refused" };
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ interviewId: string; text: string } | null>(
    token,
    { action: "interview.ics_downloaded", details: (r) => ({ interviewId: r.interviewId }), oncePerHourPerLink: true },
    async (tx, actor) => {
      if (!INTERVIEW_ID.test(interviewId)) return null;
      const i = hiringSchema.interview;
      const [row] = await tx
        .select({ id: i.id, title: i.title, startsAt: i.startsAt, lengthMinutes: i.lengthMinutes, placeKind: i.placeKind, place: i.place, meetUrl: i.meetUrl, note: i.note, icalUid: i.icalUid, sequence: i.sequence })
        .from(i)
        .innerJoin(hiringSchema.application, eq(hiringSchema.application.id, i.applicationId))
        .where(and(eq(i.id, interviewId), eq(i.applicationId, actor.applicationId), eq(i.status, "scheduled"), isNull(hiringSchema.application.outcome)));
      if (!row || !row.startsAt) return null;
      const text = buildPublishIcs({
        uid: row.icalUid ?? `${row.id}@interview.invalid`,
        sequence: row.sequence,
        stamp: now,
        start: row.startsAt,
        end: new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000),
        summary: row.title,
        location: locationText(row),
        description: row.note,
      });
      return { interviewId: row.id, text };
    },
    context,
  );
  if (!result.ok) return { state: "refused" };
  if (!result.value) return { state: "not_found" };
  return { state: "ok", filename: "interview.ics", text: result.value.text };
}

export type FirstDayIcs = { state: "ok"; filename: string; text: string } | { state: "not_found" } | { state: "refused" };

/**
 * Story 20.1: "Add to my calendar". The first day of the cookie's own application, only while its welcome page is
 * open. Recorded as `first_day.ics_downloaded` (once an hour per link).
 */
export async function getFirstDayIcs(token: string | null | undefined, context: Context): Promise<FirstDayIcs> {
  if (!token) return { state: "refused" };
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ text: string } | null>(
    token,
    { action: "first_day.ics_downloaded", oncePerHourPerLink: true },
    async (tx, actor) => {
      const view = await welcomeViewTx(tx, actor.applicationId);
      return view ? { text: firstDayIcs(view, now) } : null;
    },
    context,
  );
  if (!result.ok) return { state: "refused" };
  return result.value ? { state: "ok", filename: "first-day.ics", text: result.value.text } : { state: "not_found" };
}

/** Reasons a "link again" request is refused (`applicant_link.request_refused` details.reason). */
export const linkAgainRefusals = ["honeypot", "rate_ip", "rate_email"] as const;

export type LinkAgainAnswer = { status: 200 | 400; body: { ok: true; message: string } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } } };

const emailSchema = emailAddressSchema;

const sameAnswer = (): LinkAgainAnswer => ({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION } });

/**
 * E04-REQ-19 (AD-E4-2, AD-E4-4): "Email me my link again". In order: honeypot
 * → email shape (400) → BETTER_AUTH_URL set (otherwise the same answer, nothing
 * sent) → limits (10 an hour per address, 3 an hour per email) → one
 * transaction that issues a new link for each of the person's live
 * applications (ending none) and queues one email per application, recording
 * `applicant_link.issued` each and `applicant_link.requested` with the count.
 * The emails are sent after the response. Known and unknown emails, the
 * honeypot and the limits all get the same answer; refusals are recorded
 * (`applicant_link.request_refused`, capped per address).
 */
export async function requestLinkAgain(request: { email: string; honeypot: string; ip: string | null }, now: Date = new Date()): Promise<LinkAgainAnswer> {
  const refuse = (reason: (typeof linkAgainRefusals)[number]) =>
    recordCappedRefusal(request.ip, { action: "applicant_link.request_refused", recordType: "applicant_link", recordId: null, details: { reason, actor: PUBLIC_ACTOR.kind } }, now);
  if (request.honeypot.length > 0) {
    await refuse("honeypot");
    return sameAnswer();
  }
  const parsed = emailSchema.safeParse(request.email);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: { code: "invalid_input", message: LINK_AGAIN_INVALID_EMAIL, fields: { email: LINK_AGAIN_INVALID_EMAIL } } } };
  }
  const email = parsed.data;
  // Checked before any lookup, so a known and an unknown email still get the same answer.
  if (!canEmailLinks()) return sameAnswer();
  const keys = await linkAgainKeys(request.ip, email);
  const rate = await getDb().transaction((tx) => checkLinkAgainRateTx(tx, keys, now));
  if (rate !== "ok") {
    await refuse(rate);
    return sameAnswer();
  }

  const queued = await getDb().transaction(async (tx) => {
    const live = await liveApplicationsOfEmailTx(tx, email, now);
    const sent: (QueuedSystemMessage | null)[] = [];
    for (const target of live) sent.push((await emailLinkTx(tx, target, "link_again"))?.queued ?? null);
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "applicant_link.requested",
      outcome: "allowed",
      recordType: "applicant_link",
      recordId: null,
      details: { applicationCount: live.length, messageCount: sent.filter(Boolean).length, actor: PUBLIC_ACTOR.kind },
    });
    return sent;
  });
  sendAfterResponse(queued);
  return sameAnswer();
}
