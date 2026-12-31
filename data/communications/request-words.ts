import { longDay } from "./days";
import { PROMOTION_QUESTIONS } from "./kind-questions";
import type { Answers } from "./request";

/** Story 22.16: the short lines a request is read by. Pure. */

/** When it is, or "" where the form never asked and there is no date. A request from before it was always asked. */
export function whenWords(date: string | null, { form, when, needs }: Answers, day: (iso: string) => string = longDay): string {
  if (date) return day(date);
  if (when === "none") return "Not an event";
  return form !== 2 || needs.includes("tell") || needs.includes("signup") ? "Date not sure yet" : "";
}

/** "Friday email, Slides": where the asker would like promotion, or "". */
export function wouldLike({ lists }: Answers): string {
  const options = PROMOTION_QUESTIONS.flatMap((q) => (q.kind === "many" && q.key === "where" ? q.options : []));
  return options.filter((o) => lists.where?.includes(o.id)).map((o) => o.label).join(", ");
}

/** When they could meet: asked of a big event, and of a design or video they want to talk over. */
export function meetTimes({ needs, text }: Answers): string {
  const times = [needs.includes("design") && text.talk === "yes" ? text.meet : "", needs.includes("video") && text.videoTalk === "yes" ? text.videoMeet : "", needs.includes("event") ? text.eventMeet : ""];
  return [...new Set(times.filter(Boolean))].join(". ");
}
