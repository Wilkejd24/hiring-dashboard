// An application's steps as staff and the applicant see them.

import { asc, desc, eq, inArray } from "drizzle-orm";
import { document, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { resultsOfApplicationTx, type ResultView } from "./assessment-results";
import { assessmentSummary, assessmentTitle } from "./assessments";
import * as schema from "./schema";
import {
  stepsOf,
  type CandidateStep,
  type SetupDefinition,
  type StepKind,
  type StepQuestion,
} from "./setup-definition";
import { ownApplicationTx, laterStepsTx } from "./step-rows";

export type StepState = "not_sent" | "sent" | "completed";

export type SubmissionView = {
  id: string;
  submittedAt: Date;
  supersededAt: Date | null;
  /** A questionnaire's answers (empty for the other kinds). */
  answers: schema.QuestionnaireAnswer[];
  /** An intro video's link and note. */
  video: { url: string; note: string } | null;
  /** An assessments step's results, in the order recorded. */
  results: ResultView[];
  /** Staff recorded it for the candidate: who. Null when the candidate sent it. */
  addedByName: string | null;
  /** Staff replaced this one with a correction. */
  corrected: boolean;
  /** The completed questionnaire staff attached, while it is still on the profile. */
  file: { id: string; fileName: string } | null;
};

/** One step of an application as the profile shows it (E04-REQ-36). */
export type StepView = {
  step: CandidateStep;
  state: StepState;
  candidateStepId: string | null;
  sentAt: Date | null;
  /** Null when the step opened on apply. */
  sentByName: string | null;
  completedAt: Date | null;
  /** Every submission, newest first; superseded ones are kept (E04-REQ-32). */
  submissions: SubmissionView[];
  /** Added to the role after this candidate was entered: it can be recorded, never sent. */
  later: boolean;
};

/**
 * E04-REQ-36: every step of the application's own version, in order, with its
 * state and submissions, then the steps added to the role later (`later`):
 * those staff recorded, and the current questionnaire and intro video steps
 * that can still be recorded.
 */
export async function stepsOfApplicationTx(tx: Tx, applicationId: string): Promise<StepView[]> {
  const app = await ownApplicationTx(tx, applicationId);
  if (!app) return [];
  const rows = await tx
    .select({
      id: schema.candidateStep.id,
      stepId: schema.candidateStep.stepId,
      status: schema.candidateStep.status,
      sentAt: schema.candidateStep.sentAt,
      sentByName: user.name,
      completedAt: schema.candidateStep.completedAt,
    })
    .from(schema.candidateStep)
    .leftJoin(user, eq(user.id, schema.candidateStep.sentBy))
    .where(eq(schema.candidateStep.applicationId, applicationId))
    .orderBy(asc(schema.candidateStep.completedAt), asc(schema.candidateStep.id));
  const later = await laterStepsTx(tx, app, rows.map((r) => r.stepId));
  const steps = [...stepsOf(app.definition).map((step) => ({ step, later: false })), ...[...later.recorded, ...later.open].map((step) => ({ step, later: true }))];
  if (steps.length === 0) return [];
  const submissions = await tx
    .select({ s: schema.stepSubmission, addedByName: user.name, fileName: document.fileName, removedAt: document.removedAt })
    .from(schema.stepSubmission)
    .leftJoin(user, eq(user.id, schema.stepSubmission.addedBy))
    .leftJoin(document, eq(document.id, schema.stepSubmission.documentId))
    .where(eq(schema.stepSubmission.applicationId, applicationId))
    .orderBy(desc(schema.stepSubmission.submittedAt), desc(schema.stepSubmission.id));
  const results = new Map(
    submissions.some(({ s }) => s.content.kind === "assessments") ? (await resultsOfApplicationTx(tx, applicationId)).map((r) => [r.id, r]) : [],
  );
  return steps.map(({ step, later }) => {
    const row = rows.find((r) => r.stepId === step.id);
    const own = row ? submissions.filter(({ s }) => s.candidateStepId === row.id) : [];
    return {
      step,
      later,
      state: row?.status ?? "not_sent",
      candidateStepId: row?.id ?? null,
      sentAt: row?.sentAt ?? null,
      sentByName: row?.sentByName ?? null,
      completedAt: row?.completedAt ?? null,
      submissions: own.map(({ s, addedByName, fileName, removedAt }) => ({
        id: s.id,
        submittedAt: s.submittedAt,
        supersededAt: s.supersededAt,
        answers: s.content.kind === "questionnaire" ? s.content.answers : [],
        video: s.content.kind === "intro_video" ? { url: s.content.url, note: s.content.note } : null,
        results: s.content.kind === "assessments" ? s.content.resultIds.map((id) => results.get(id)).filter((r): r is ResultView => Boolean(r)) : [],
        addedByName: s.addedBy ? (addedByName ?? "staff") : null,
        // A correction supersedes and inserts at the same instant; Ask again inserts nothing.
        corrected: s.supersededAt !== null && own.some((o) => o.s.addedBy !== null && o.s.submittedAt.getTime() === s.supersededAt!.getTime()),
        file: s.documentId && fileName && !removedAt ? { id: s.documentId, fileName } : null,
      })),
    };
  });
}

/** E04-REQ-36: completed and total steps per application of a role ("2 of 3 done · 1 sent"). Every kind counts (story 4.4). */
export async function stepCountsTx(tx: Tx, roleId: string): Promise<Record<string, { completed: number; total: number; sent: number }>> {
  const apps = await tx
    .select({ id: schema.application.id, definition: schema.roleSetupVersion.definition })
    .from(schema.application)
    .innerJoin(schema.roleSetupVersion, eq(schema.roleSetupVersion.id, schema.application.setupVersionId))
    .where(eq(schema.application.roleId, roleId));
  if (apps.length === 0) return {};
  const rows = await tx
    .select({ applicationId: schema.candidateStep.applicationId, stepId: schema.candidateStep.stepId, status: schema.candidateStep.status })
    .from(schema.candidateStep)
    .where(inArray(schema.candidateStep.applicationId, apps.map((a) => a.id)));
  return Object.fromEntries(
    apps.flatMap((a) => {
      const mine = rows.filter((r) => r.applicationId === a.id);
      // A step recorded after being added to the role counts for this candidate too.
      const total = new Set([...stepsOf(a.definition).map((s) => s.id), ...mine.map((r) => r.stepId)]).size;
      if (total === 0) return [];
      const count = (status: string) => mine.filter((r) => r.status === status).length;
      return [[a.id, { completed: count("completed"), total, sent: count("sent") }]];
    }),
  );
}

/** How a step reads on the applicant's own page (E04-UJ-2). */
export type ApplicantStepState = "waiting" | "to_do" | "sent";

/** One step as the applicant sees it: never who sent it, never a superseded answer. */
export type ApplicantStep = {
  id: string;
  kind: StepKind;
  title: string;
  instructions: string;
  state: ApplicantStepState;
  /** A questionnaire's questions while it is To do. */
  questions: StepQuestion[];
  /** What they sent, while it is Sent: a questionnaire's answers, */
  answers: schema.QuestionnaireAnswer[];
  /** an intro video's link and note, */
  video: { url: string; note: string } | null;
  /** or an assessments step's results (title and summary only: never who recorded them or a file). */
  results: { title: string; summary: string; notes: string | null; hasFile: boolean }[];
  completedAt: Date | null;
};

/**
 * E04-REQ-20, 28..34: the application's steps for its own page, in order.
 * A step not sent is "Waiting for the church"; a sent one is To do; a
 * completed one is Sent, with what was sent.
 */
export async function applicantStepsTx(tx: Tx, applicationId: string): Promise<ApplicantStep[]> {
  const views = await stepsOfApplicationTx(tx, applicationId);
  const app = await ownApplicationTx(tx, applicationId);
  const closed = Boolean(app?.outcome);
  // Steps added to the role later were never the candidate's to see.
  return views.filter((v) => !v.later).map((v) => {
    // A closed application can't be answered: a sent step waits rather than showing To do.
    // A step staff recorded without ever sending it was never asked of them, so it stays unlisted.
    const state: ApplicantStepState =
      v.state === "not_sent" || v.sentAt === null || (v.state === "sent" && closed) ? "waiting" : v.state === "sent" ? "to_do" : "sent";
    const submitted = v.submissions.find((s) => s.supersededAt === null);
    // What staff typed in for them shows as done, without its content.
    const live = submitted?.addedByName ? undefined : submitted;
    return {
      id: v.step.id,
      kind: v.step.kind,
      title: v.step.title,
      instructions: v.step.instructions,
      state,
      questions: state === "to_do" && v.step.kind === "questionnaire" ? v.step.questions : [],
      answers: state === "sent" && live ? live.answers : [],
      video: state === "sent" && live ? live.video : null,
      results:
        state === "sent" && live
          ? live.results.map((r) => ({ title: assessmentTitle(r.assessment, r.otherName), summary: assessmentSummary(r.assessment, r.fields), notes: r.notes, hasFile: r.document !== null }))
          : [],
      completedAt: state === "sent" ? v.completedAt : null,
    };
  });
}

/** The steps a role's apply page lists before Submit (INV-4): title, kind and instructions only. */
export type PublicStep = { id: string; kind: StepKind; title: string; instructions: string };

export function publicStepsOf(definition: SetupDefinition): PublicStep[] {
  return stepsOf(definition).map((s) => ({ id: s.id, kind: s.kind, title: s.title, instructions: s.instructions }));
}
