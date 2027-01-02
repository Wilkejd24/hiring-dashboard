import { z } from "zod";
import { recordAuditEvent } from "@/data/core/audit";
import { resultsOfApplicationsTx, type ResultView } from "@/data/hiring/assessment-results";
import { versionsOf } from "@/data/hiring/role-versions";
import { comparedApplicationsTx, comparedDocumentsTx, comparedNotesTx, comparedQuestionnairesTx, markComparedOpenedTx } from "@/data/hiring/compare";
import { COMPARE_MAX, COMPARE_MIN } from "@/data/hiring/compare-model";
import type { ApplicationOutcome, ApplicationRating } from "@/data/hiring/model";
import type { FormAnswer } from "@/data/hiring/schema";
import { scorecardInterviewsOfTx } from "@/data/hiring/scorecards";
import { stageLabel, stageLabelText, stepsOf } from "@/data/hiring/setup-definition";
import { can } from "@/data/identity/permissions";
import { withAccess, type Actor } from "./index";
import { canSee, limitedRefusal, roleScopeTx } from "./role-limit";
import { scorecardViewFor, type ScorecardView } from "./scorecards";

export type ComparedCandidate = {
  id: string;
  name: string;
  rating: ApplicationRating | null;
  outcome: ApplicationOutcome | null;
  stageName: string;
  documents: { id: string; fileName: string; mediaType: string; sizeBytes: number }[];
  assessments: ResultView[];
  scorecards: { interviewId: string; view: ScorecardView }[];
  /** Newest first, without replies. */
  notes: { id: string; authorName: string; body: string; createdAt: Date }[];
};

/** One question, with each candidate's answer in the candidates' order; null where they weren't asked. A video question's links are in `videos`, in the same order. */
export type ComparedQuestion = { id: string; group: string; label: string; answers: (string | null)[]; videos: (FormAnswer["videos"] | null)[] };

export type Comparison = { roleTitle: string; candidates: ComparedCandidate[]; questions: ComparedQuestion[] };

const idsSchema = z.array(z.uuid()).min(COMPARE_MIN).max(COMPARE_MAX);

const FORM_GROUP = "On the application form";

/**
 * Two to four candidates of one role side by side. The same rules as each
 * profile: a limited role refuses anyone not on it (an invited interviewer may
 * see only the candidates they interview), scorecards follow the profile's
 * rule, and each profile shown is logged as viewed and counts as opened. No
 * total, rank or score of a person is worked out. Null when an id isn't a
 * candidate of this role.
 */
export async function getComparison(actor: Actor | null, roleId: string, applicationIds: string[], now: Date = new Date()): Promise<Comparison | null> {
  const ids = [...new Set(applicationIds)];
  const askable = z.uuid().safeParse(roleId).success && idsSchema.safeParse(ids).success;
  return withAccess<Comparison | null>(
    actor,
    { permission: "candidate.view", action: "comparison.viewed", record: { type: "comparison" }, details: (c) => ({ roleId, count: c.candidates.length }) },
    async (tx, viewer) => {
      // Checked after the permission, so someone without it is refused whatever the address says (story 19.1).
      if (!askable) return null;
      const found = await comparedApplicationsTx(tx, roleId, ids);
      if (found.length !== ids.length) return null;
      const scope = await roleScopeTx(tx, viewer);
      if (!ids.every((id) => canSee(scope, roleId, id))) throw limitedRefusal();
      const apps = ids.map((id) => found.find((a) => a.id === id)!);

      const versions = await versionsOf(tx, [roleId]);
      const documents = await comparedDocumentsTx(tx, ids);
      const questionnaires = await comparedQuestionnairesTx(tx, ids);
      const results = await resultsOfApplicationsTx(tx, ids);
      const interviews = await scorecardInterviewsOfTx(tx, ids, now);
      const notes = await comparedNotesTx(tx, ids);
      const firstOpened = await markComparedOpenedTx(tx, ids, viewer.userId);
      const manages = can(viewer, "role.manage");

      const candidates = apps.map((a) => ({
        id: a.id,
        name: a.name,
        rating: a.rating,
        outcome: a.outcome,
        stageName: stageLabelText(stageLabel(a.stageId, [...versions.values()])),
        documents: documents.filter((d) => d.applicationId === a.id),
        assessments: results.filter((r) => r.applicationId === a.id && r.supersededAt === null),
        scorecards: interviews
          .filter((i) => i.applicationId === a.id)
          .flatMap((i) => {
            const view = scorecardViewFor(i, viewer.userId, manages);
            return view ? [{ interviewId: i.interviewId, view }] : [];
          }),
        notes: notes.filter((n) => n.applicationId === a.id),
      }));

      // Lined up by question: the form's own questions first, then each questionnaire's.
      const titles = new Map([...versions.values()].sort((x, y) => x.version - y.version).flatMap((v) => stepsOf(v.definition).map((s) => [s.id, s.title] as const)));
      const questions = new Map<string, ComparedQuestion>();
      const put = (at: number, id: string, group: string, label: string, answer: string, videos: FormAnswer["videos"] | null = null) => {
        const q = questions.get(id) ?? { id, group, label, answers: apps.map(() => null), videos: apps.map(() => null) };
        q.answers[at] = answer;
        q.videos[at] = videos;
        questions.set(id, q);
      };
      apps.forEach((a, at) => (a.formAnswers ?? []).forEach((f) => put(at, `form:${f.questionId}`, FORM_GROUP, f.label, f.answer, f.videos)));
      apps.forEach((a, at) =>
        questionnaires
          .filter((s) => s.applicationId === a.id)
          .forEach((s) => s.answers.forEach((f) => put(at, `${s.stepId}:${f.questionId}`, titles.get(s.stepId) ?? "Questionnaire", f.label, f.answer))),
      );

      for (const a of apps) {
        await recordAuditEvent(tx, {
          actorUserId: viewer.userId,
          action: "application.viewed",
          outcome: "allowed",
          recordType: "application",
          recordId: a.id,
          details: { roleId, personId: a.personId, comparedCount: apps.length, firstOpen: firstOpened.has(a.id) },
        });
      }

      const groups = [...new Set([...questions.values()].map((q) => q.group))];
      return { roleTitle: apps[0].roleTitle, candidates, questions: [...questions.values()].sort((x, y) => groups.indexOf(x.group) - groups.indexOf(y.group)) };
    },
  );
}
