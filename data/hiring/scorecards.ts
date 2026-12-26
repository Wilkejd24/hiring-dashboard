import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { person, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import type { Rating, RecommendationId, ScorecardInput } from "./scorecard-model";
import { application, interview, interviewInterviewer, interviewScorecard, interviewTemplate, role } from "./schema";

/** Reads and writes for interview scorecards (Epic 16 story 5). Who may see what is decided in data/access/scorecards.ts. */

/** How long after an interview an unfilled scorecard is still asked for. */
export const SCORECARD_ASK_DAYS = 60;

/** A template's own list, to be kept on the interview booked from it; null uses the role's. */
export async function templateScorecardItemsTx(tx: Tx, templateId: string | null | undefined): Promise<string[] | null> {
  if (!templateId) return null;
  const [row] = await tx.select({ items: interviewTemplate.scorecardItems }).from(interviewTemplate).where(eq(interviewTemplate.id, templateId));
  return row && row.items.length > 0 ? row.items : null;
}

const ended = (now: Date) => sql`${interview.startsAt} + make_interval(mins => ${interview.lengthMinutes}) <= ${now.toISOString()}::timestamptz`;

export type ScorecardRow = { userId: string; name: string; recommendation: RecommendationId; ratings: Rating[]; comment: string | null; submittedAt: Date };
export type ScorecardInterview = { interviewId: string; items: string[]; interviewers: { userId: string; name: string }[]; cards: ScorecardRow[] };

/** The application's interviews that have happened and have something to rate (or a scorecard already). */
export async function scorecardInterviewsTx(tx: Tx, applicationId: string, now: Date): Promise<ScorecardInterview[]> {
  return scorecardInterviewsOfTx(tx, [applicationId], now);
}

/** The same for several applications at once (the compare page). */
export async function scorecardInterviewsOfTx(tx: Tx, applicationIds: string[], now: Date): Promise<(ScorecardInterview & { applicationId: string })[]> {
  const rows = await tx
    .select({ id: interview.id, applicationId: interview.applicationId, own: interview.scorecardItems, fromRole: role.scorecardItems })
    .from(interview)
    .innerJoin(application, eq(application.id, interview.applicationId))
    .innerJoin(role, eq(role.id, application.roleId))
    .where(and(inArray(interview.applicationId, applicationIds), eq(interview.status, "scheduled"), ended(now)))
    .orderBy(asc(interview.startsAt), asc(interview.id));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const people = await tx
    .select({ interviewId: interviewInterviewer.interviewId, userId: user.id, name: user.name })
    .from(interviewInterviewer)
    .innerJoin(user, eq(user.id, interviewInterviewer.userId))
    .where(inArray(interviewInterviewer.interviewId, ids))
    .orderBy(asc(user.name), asc(user.id));
  const cards = await tx
    .select({
      interviewId: interviewScorecard.interviewId,
      userId: interviewScorecard.userId,
      name: user.name,
      recommendation: interviewScorecard.recommendation,
      ratings: interviewScorecard.ratings,
      comment: interviewScorecard.comment,
      submittedAt: interviewScorecard.submittedAt,
    })
    .from(interviewScorecard)
    .innerJoin(user, eq(user.id, interviewScorecard.userId))
    .where(inArray(interviewScorecard.interviewId, ids))
    .orderBy(asc(interviewScorecard.submittedAt), asc(interviewScorecard.userId));
  return rows
    .map((r) => ({
      interviewId: r.id,
      applicationId: r.applicationId,
      items: r.own ?? r.fromRole,
      interviewers: people.filter((p) => p.interviewId === r.id).map((p) => ({ userId: p.userId, name: p.name })),
      cards: cards.filter((c) => c.interviewId === r.id).map(({ interviewId: _, ...c }) => c),
    }))
    .filter((r) => r.items.length > 0 || r.cards.length > 0);
}

/**
 * Saves one interviewer's scorecard. Null when this person may not fill one in
 * (not on the interview, it hasn't happened, or there is nothing to rate). The
 * first scorecard fixes the interview's list, so everyone rates the same things.
 */
export async function saveScorecardTx(tx: Tx, interviewId: string, userId: string, input: ScorecardInput, now: Date): Promise<{ applicationId: string; ratedCount: number } | null> {
  const [row] = await tx
    .select({ applicationId: interview.applicationId, own: interview.scorecardItems, fromRole: role.scorecardItems })
    .from(interview)
    .innerJoin(interviewInterviewer, and(eq(interviewInterviewer.interviewId, interview.id), eq(interviewInterviewer.userId, userId)))
    .innerJoin(application, eq(application.id, interview.applicationId))
    .innerJoin(role, eq(role.id, application.roleId))
    .where(and(eq(interview.id, interviewId), eq(interview.status, "scheduled"), ended(now)))
    .for("update", { of: interview });
  if (!row) return null;
  const items = row.own ?? row.fromRole;
  if (items.length === 0) return null;
  if (!row.own) await tx.update(interview).set({ scorecardItems: items }).where(eq(interview.id, interviewId));
  const ratings = items.map((item) => ({ item, rating: input.ratings.find((r) => r.item === item)?.rating ?? null }));
  const values = { recommendation: input.recommendation, ratings, comment: input.comment || null, updatedAt: now };
  await tx
    .insert(interviewScorecard)
    .values({ interviewId, userId, applicationId: row.applicationId, submittedAt: now, ...values })
    .onConflictDoUpdate({ target: [interviewScorecard.interviewId, interviewScorecard.userId], set: values });
  return { applicationId: row.applicationId, ratedCount: ratings.filter((r) => r.rating !== null).length };
}

export type ScorecardAsk = { interviewId: string; applicationId: string; roleId: string; roleTitle: string; candidateName: string; startsAt: Date };

/** This person's unfilled scorecards: recent interviews they were on, for applications still in play. */
export async function myScorecardAsksTx(tx: Tx, userId: string, now: Date): Promise<ScorecardAsk[]> {
  const since = new Date(now.getTime() - SCORECARD_ASK_DAYS * 86_400_000);
  const rows = await tx
    .select({
      interviewId: interview.id,
      applicationId: application.id,
      roleId: role.id,
      roleTitle: role.title,
      candidateName: person.name,
      startsAt: interview.startsAt,
    })
    .from(interviewInterviewer)
    .innerJoin(interview, eq(interview.id, interviewInterviewer.interviewId))
    .innerJoin(application, eq(application.id, interview.applicationId))
    .innerJoin(person, eq(person.id, application.personId))
    .innerJoin(role, eq(role.id, application.roleId))
    .leftJoin(interviewScorecard, and(eq(interviewScorecard.interviewId, interview.id), eq(interviewScorecard.userId, userId)))
    .where(
      and(
        eq(interviewInterviewer.userId, userId),
        eq(interview.status, "scheduled"),
        ended(now),
        gte(interview.startsAt, since),
        isNull(interviewScorecard.userId),
        isNull(application.outcome),
        isNull(person.archivedAt),
        sql`cardinality(coalesce(${interview.scorecardItems}, ${role.scorecardItems})) > 0`,
      ),
    )
    .orderBy(desc(interview.startsAt), asc(interview.id));
  return rows.map((r) => ({ ...r, startsAt: r.startsAt! }));
}
