/** Which of the five setup steps are done, and the line the Review step shows for each, read from the saved role. */
import type { RolePage } from "@/data/access/roles";
import type { CandidateStep, FormQuestion, Stage } from "@/data/hiring/setup-definition";
import type { StepSummary } from "./review-step";
import { SETUP_STEPS } from "./setup-model";

export function setupProgress(role: RolePage["role"], stages: Stage[], candidateSteps: CandidateStep[], questions: FormQuestion[]) {
  const applicationDone = !role.takesApplications || Boolean(role.publicDescription?.trim());
  const done = [role.title.trim().length > 0, applicationDone, stages.length >= 1, true, role.status !== "draft"];
  const yesNo = (v: boolean) => (v ? "Yes" : "No");
  const summaries: StepSummary[] = [
    {
      n: 1,
      name: SETUP_STEPS[0].name,
      summary: `${role.title} · Works with minors: ${yesNo(role.worksWithMinors)}`,
      done: done[0],
      required: true,
      missing: "Add a title.",
    },
    {
      n: 2,
      name: SETUP_STEPS[1].name,
      summary: `${role.takesApplications ? "Taking applications online" : "Not taking applications online"}${
        role.takesApplications ? (applicationDone ? " · public description added" : " · no public description yet") : ""
      } · ${questions.length} form ${questions.length === 1 ? "question" : "questions"}`,
      done: done[1],
      required: true,
      missing: "Add a public description, or turn off Take applications online.",
    },
    {
      n: 3,
      name: SETUP_STEPS[2].name,
      summary: stages.length > 0 ? stages.map((s) => s.name).join(" → ") : "No stages",
      done: done[2],
      required: true,
      missing: "Add at least one stage.",
    },
    {
      n: 4,
      name: SETUP_STEPS[3].name,
      summary: candidateSteps.length > 0 ? candidateSteps.map((s) => s.title).join(", ") : "None",
      done: done[3],
      required: false,
      missing: "",
    },
  ];
  return { done, summaries };
}
