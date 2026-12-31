import type { Answers } from "./request";

/** Story 22.16: what a person is given to make for a request. The one rule for the answer form, the server and the lists. Pure. */

/** Every need but telling, which becomes places on the plan. */
export const JOB_KINDS = ["design", "print", "signup", "video", "web", "event", "other"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_NAMES: Record<JobKind, string> = { design: "Design", print: "Printing", signup: "Sign-up", video: "Video", web: "Website change", event: "Meeting", other: "Something else" };

const printsDesign = ({ needs, text }: Answers) => needs.includes("design") && text.print === "yes";

/** In the order the needs were picked, printing after its design. A design to print and separate printing are one job. */
export function jobsFor(answers: Answers): JobKind[] {
  const jobs = answers.needs.flatMap((need): JobKind[] => (need === "tell" ? [] : need === "design" && printsDesign(answers) ? ["design", "print"] : [need]));
  return [...new Set(jobs)];
}

/** The day the asker said they need it. */
export function askedDay(kind: JobKind, answers: Answers): string | undefined {
  const { text, needs } = answers;
  if (kind === "print") return [needs.includes("print") ? text.printBy : undefined, printsDesign(answers) ? text.designBy : undefined].filter(Boolean).sort()[0];
  if (kind === "design") return text.designBy;
  return kind === "video" ? text.videoBy : kind === "web" ? text.webBy : kind === "other" ? text.otherBy : undefined;
}
