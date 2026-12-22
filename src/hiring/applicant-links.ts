import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { messageReply } from "@/src/comms/schema";
import { v7 as uuidv7 } from "uuid";
import { document, person, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicantLinkAlive, APPLICANT_LINK_DAYS_AFTER_OUTCOME, type ApplicationOutcome } from "./model";
import * as schema from "./schema";

/**
 * The applicant's personal link (E04-REQ-17..20, AD-E4-2). A token is 32
 * random bytes in base64url; only its SHA-256 (hex) is stored. Each operation
 * takes an open transaction and checks nothing about the caller:
 * `src/access/applicant.ts` and `src/access/public.ts` reach them behind
 * their gates. Nothing here logs, and no token leaves this module except to
 * the caller that will email it.
 */

/** A token as `newToken` makes it: 32 bytes in base64url, no padding. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes, base64url without padding (43 characters). */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** True when `token` has the shape `newToken` makes; anything else is unknown without a query. */
export function isTokenShaped(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

/** The stored form of a token: SHA-256, hex. */
export async function hashToken(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type IssuedLink = { linkId: string; token: string };

/**
 * E04-REQ-19, AD-E4-2: issues a new link for the application, beside any
 * others (issuing ends none: see `endOlderLinksTx`). Returns the new link's id
 * and its token: the only copy, for the caller to email. Null when the
 * application is unknown. `created_at` is the insert time; `at` exists for
 * tests only (callers never pass a request's start time, which would make a
 * later link look older: E04-REQ-18).
 */
export async function issueLinkTx(tx: Tx, applicationId: string, at?: Date): Promise<IssuedLink | null> {
  const [found] = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, applicationId));
  if (!found) return null;
  const token = newToken();
  const linkId = uuidv7();
  await tx.insert(schema.applicantLink).values({ id: linkId, applicationId, tokenHash: await hashToken(token), createdAt: at ?? new Date() });
  return { linkId, token };
}

/** Removes a link just issued whose email could not be queued (the person has no address). */
export async function dropLinkTx(tx: Tx, linkId: string): Promise<void> {
  await tx.delete(schema.applicantLink).where(eq(schema.applicantLink.id, linkId));
}

/**
 * Locks the application's links (so two opens at the same moment run one after the other) and reads the opened one:
 * a link ended by a newer open that finished first is seen as ended here, so no cookie is set for it (story 4.6 #10).
 */
export async function lockOpenedLinkTx(tx: Tx, applicationId: string, openedLinkId: string): Promise<{ createdAt: Date; replacedAt: Date | null } | null> {
  const links = await tx
    .select({ id: schema.applicantLink.id, createdAt: schema.applicantLink.createdAt, replacedAt: schema.applicantLink.replacedAt })
    .from(schema.applicantLink)
    .where(eq(schema.applicantLink.applicationId, applicationId))
    .orderBy(schema.applicantLink.id)
    .for("update");
  return links.find((l) => l.id === openedLinkId) ?? null;
}

/**
 * E04-REQ-18 (ADR: applicant links coexist): when a link is opened, the links
 * of its application issued before it that still work are ended
 * (`replaced_at`), so older and forwarded links die once the applicant uses a
 * newer one. A link issued after the opened one keeps working: opening an
 * older link never ends a newer one. "Before" is by `created_at`, then by id
 * (ids are time-ordered UUIDv7). Returns how many were ended.
 */
export async function endOlderLinksTx(tx: Tx, applicationId: string, openedLinkId: string, now: Date = new Date()): Promise<number> {
  const opened = await lockOpenedLinkTx(tx, applicationId, openedLinkId);
  if (!opened || opened.replacedAt) return 0;
  const ended = await tx
    .update(schema.applicantLink)
    .set({ replacedAt: now })
    .where(
      and(
        eq(schema.applicantLink.applicationId, applicationId),
        isNull(schema.applicantLink.replacedAt),
        or(
          lt(schema.applicantLink.createdAt, opened.createdAt),
          and(eq(schema.applicantLink.createdAt, opened.createdAt), lt(schema.applicantLink.id, openedLinkId)),
        ),
      ),
    )
    .returning({ id: schema.applicantLink.id });
  return ended.length;
}

/** A stored link with what decides whether it still works. */
export type FoundLink = {
  linkId: string;
  applicationId: string;
  replacedAt: Date | null;
  outcome: ApplicationOutcome | null;
  decidedAt: Date | null;
  /** Story 6.11: the person is archived; their links don't work until unarchived and a new one is sent. */
  archived: boolean;
  /** Epic 8: the Hired application's onboarding, which sets how long its link lives (AD-E8-7). */
  onboarding: { startDate: string; status: string } | null;
};

/** The link whose token hashes to `tokenHash`, with its application's outcome. Null when there is none. */
export async function findLinkTx(tx: Tx, tokenHash: string): Promise<FoundLink | null> {
  const [row] = await tx
    .select({
      linkId: schema.applicantLink.id,
      applicationId: schema.applicantLink.applicationId,
      replacedAt: schema.applicantLink.replacedAt,
      outcome: schema.application.outcome,
      decidedAt: schema.application.decidedAt,
      archived: sql<boolean>`${person.archivedAt} is not null`,
      startDate: schema.onboarding.startDate,
      onboardingStatus: schema.onboarding.status,
    })
    .from(schema.applicantLink)
    .innerJoin(schema.application, eq(schema.application.id, schema.applicantLink.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .leftJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(eq(schema.applicantLink.tokenHash, tokenHash));
  if (!row) return null;
  const { startDate, onboardingStatus, ...link } = row;
  return { ...link, onboarding: startDate && onboardingStatus ? { startDate, status: onboardingStatus } : null };
}

/** Why a link does or doesn't work (E04-REQ-18); the refusal rule recorded in `applicant_link.refused`. */
export const linkStates = ["ok", "unknown", "replaced", "expired", "archived"] as const;
export type LinkState = (typeof linkStates)[number];
export type LinkRefusal = Exclude<LinkState, "ok">;

/**
 * E04-REQ-18 (D3): `unknown` when there is no such link, `archived` while
 * its person is archived (story 6.11), `replaced` when another link of the
 * application was opened since, `expired` when the application's outcome was
 * decided more than 30 days ago, otherwise `ok`.
 */
export function linkState(
  link: (Pick<FoundLink, "replacedAt" | "outcome" | "decidedAt"> & { archived?: boolean; onboarding?: FoundLink["onboarding"] }) | null,
  now: Date = new Date(),
): LinkState {
  if (!link) return "unknown";
  if (link.archived) return "archived";
  if (link.replacedAt) return "replaced";
  return applicantLinkAlive(link, now) ? "ok" : "expired";
}

export { APPLICANT_LINK_DAYS_AFTER_OUTCOME };

/** One of a person's applications whose link may still work. */
export type LiveApplication = { applicationId: string; roleTitle: string };

/**
 * E04-REQ-19: the applications of the person with this email (case-insensitive)
 * whose link would still work (no outcome, or decided at most 30 days ago),
 * oldest first. Empty for an unknown email or an archived person (story 6.11).
 */
export async function liveApplicationsOfEmailTx(tx: Tx, email: string, now: Date = new Date()): Promise<LiveApplication[]> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];
  const rows = await tx
    .select({
      applicationId: schema.application.id,
      roleTitle: schema.role.title,
      outcome: schema.application.outcome,
      decidedAt: schema.application.decidedAt,
      startDate: schema.onboarding.startDate,
      onboardingStatus: schema.onboarding.status,
    })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .leftJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(and(sql`lower(${person.email}) = ${normalized}`, isNull(person.archivedAt)))
    .orderBy(asc(schema.application.createdAt), asc(schema.application.id));
  return rows
    .filter((r) => applicantLinkAlive({ ...r, onboarding: r.startDate && r.onboardingStatus ? { startDate: r.startDate, status: r.onboardingStatus } : null }, now)).map((r) => ({ applicationId: r.applicationId, roleTitle: r.roleTitle }));
}

/** The application's role title and whether its link would still work, for the acknowledgment (new and repeat applications); `closed` when it has an outcome. */
export async function linkTargetTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<{ roleTitle: string; alive: boolean; closed: boolean } | null> {
  const [row] = await tx
    .select({ roleTitle: schema.role.title, outcome: schema.application.outcome, decidedAt: schema.application.decidedAt })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.id, applicationId));
  return row ? { roleTitle: row.roleTitle, alive: applicantLinkAlive(row, now), closed: row.outcome !== null } : null;
}

/**
 * What the applicant's own page shows (E04-REQ-17, 20): the role's title, when
 * they applied, whether the application is closed (never the outcome or its
 * reason), and the names of the documents they sent on this application (the
 * form's files and their step uploads: `uploaded_by` null) that are not
 * removed. Never a document staff uploaded (INV-8), nor one that came in by email (Epic 16: whoever holds the
 * reply address can send one, so it isn't surely theirs). Nothing else: no stage,
 * rating, note, history or staff name.
 */
export type ApplicantView = {
  roleTitle: string;
  submittedAt: Date;
  closed: boolean;
  documents: { name: string }[];
};

/** E04-REQ-20: the view of one application, by the id the link gave (INV-8). Null when unknown. */
export async function applicantViewTx(tx: Tx, applicationId: string): Promise<ApplicantView | null> {
  const [app] = await tx
    .select({ roleTitle: schema.role.title, submittedAt: schema.application.createdAt, outcome: schema.application.outcome })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const documents = await tx
    .select({ name: document.fileName })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .where(
      and(
        eq(schema.applicationDocument.applicationId, applicationId),
        isNull(document.removedAt),
        isNull(document.uploadedBy),
        sql`not exists (select 1 from ${messageReply} r, jsonb_array_elements(r.files) f where r.application_id = ${schema.applicationDocument.applicationId} and f->>'documentId' = ${document.id}::text)`,
      ),
    )
    .orderBy(asc(document.uploadedAt), asc(document.id));
  return { roleTitle: app.roleTitle, submittedAt: app.submittedAt, closed: app.outcome !== null, documents };
}

/**
 * Epic 8 story 8.5 (E08-REQ-36, AD-E8-7): what the new hire's welcome page shows: the role, the start date, when
 * and where to arrive, who to ask for (a staff member's name and work email), what to bring, the first-day schedule
 * (their own tasks come from `getWelcomeTasks`, story 8.6). Logistics only: never a note,
 * rating, stage, history or another person's data (INV-8).
 */
export type WelcomeView = {
  roleTitle: string;
  firstName: string;
  startDate: string;
  /** `HH:MM`, 24-hour, church time. */
  arrivalTime: string | null;
  place: string | null;
  contact: { name: string; email: string } | null;
  bring: string | null;
  schedule: { time: string; title: string }[];
  onboardingId: string;
};

/** The welcome view of one application, or null when it isn't Hired with an onboarding that isn't cancelled (the server decides, from this alone). */
export async function welcomeViewTx(tx: Tx, applicationId: string): Promise<WelcomeView | null> {
  const [row] = await tx
    .select({
      roleTitle: schema.role.title,
      personName: person.name,
      outcome: schema.application.outcome,
      onboardingId: schema.onboarding.id,
      status: schema.onboarding.status,
      startDate: schema.onboarding.startDate,
      arrivalTime: schema.onboarding.arrivalTime,
      place: schema.onboarding.place,
      bring: schema.onboarding.bring,
      schedule: schema.onboarding.schedule,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      contactName: user.name,
      contactEmail: user.email,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .innerJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .leftJoin(user, and(eq(user.id, schema.onboarding.contactUserId), eq(user.active, true)))
    .where(eq(schema.application.id, applicationId));
  // The welcome page opens only once staff have sent the welcome (a link the person already holds shows the applicant page until then).
  if (!row || row.outcome !== "hired" || row.status === "cancelled" || !row.welcomeSentAt) return null;
  return {
    roleTitle: row.roleTitle,
    firstName: row.personName.trim().split(/\s+/)[0] ?? row.personName,
    startDate: row.startDate,
    arrivalTime: row.arrivalTime ? row.arrivalTime.slice(0, 5) : null,
    place: row.place,
    contact: row.contactName && row.contactEmail ? { name: row.contactName, email: row.contactEmail } : null,
    bring: row.bring,
    schedule: row.schedule,
    onboardingId: row.onboardingId,
  };
}
