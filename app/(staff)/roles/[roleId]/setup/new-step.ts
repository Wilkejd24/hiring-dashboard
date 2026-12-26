/** A blank candidate step or step question, as the Add buttons make them. */
import type { CandidateStep, StepQuestion } from "@/data/hiring/setup-definition";
import type { StepKind } from "@/data/hiring/setup-text";

const DEFAULT_TITLES: Record<StepKind, string> = { questionnaire: "Questionnaire", intro_video: "Intro video", assessments: "Assessments" };

export function newQuestion(): StepQuestion {
  return { id: crypto.randomUUID(), label: "", help: "", required: false, long: false };
}

export function newStep(kind: StepKind, taken: CandidateStep[]): CandidateStep {
  const used = new Set(taken.map((s) => s.title.toLowerCase()));
  let title = DEFAULT_TITLES[kind];
  for (let i = 2; used.has(title.toLowerCase()); i++) title = `${DEFAULT_TITLES[kind]} ${i}`;
  const base = { id: crypto.randomUUID(), title, instructions: "", openOnApply: false };
  return kind === "questionnaire" ? { ...base, kind, questions: [newQuestion()] } : { ...base, kind };
}
