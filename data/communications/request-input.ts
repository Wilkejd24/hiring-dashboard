import { basicsFor } from "./basics";
import { addDays, isDay } from "./days";
import { AUDIENCE_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "./model";
import { cleanAnswers, type Answers, type RequestWhen } from "./request";

/** The whole request form as it may be kept, and each thing to put right. Pure; the server decides. */

export const NEEDS_PRINT_FILE = "Add the file or a link, or tick that Communications has it.";
export type CleanRequest = { what: string; audience: string; onDate: string | null; details: string; answers: Answers };

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The spots something is being sent in. */
function spotsSent(input: RequestInput): string[] {
  const sent = input?.attachments;
  const removed = Array.isArray(sent?.removed) ? sent.removed : [];
  return Array.isArray(sent?.items) ? sent.items.filter((i) => i && !removed.includes(i.id ?? "")).map((i) => i.spot) : [];
}

/**
 * `keep`: the date a request being changed already has, which may be past by now. `dated`: it started from an event or has
 * a date already. A form without `answers.form` is the one before story 22.16, saved by its own rules. `kept`: the other
 * days a request being changed already has.
 */
export function cleanRequest(input: RequestInput, today: string, keep: string | null, dated: boolean, kept?: Answers["text"]): { values: CleanRequest; problems: Record<string, string> } {
  const problems: Record<string, string> = {};
  const newForm = input?.answers?.form === 2;
  const chosen: RequestWhen = input?.when === "unsure" || input?.when === "none" ? input.when : "date";
  const needs = newForm && Array.isArray(input.answers.needs) ? input.answers.needs : [];
  const basics = newForm ? basicsFor(needs, chosen, dated) : { audience: true, when: true, date: chosen === "date", dateNeeded: chosen === "date" };

  /** The new form's words for a box left empty; the older one said one thing for empty and too long. */
  const missing = (value: string, max: number, empty: string, older: string) => (!value && newForm ? empty : !value || value.length > max ? older : null);
  const what = text(input?.what);
  const noWhat = missing(what, WHAT_MAX, "Say what it is for.", `Say what it is, in up to ${WHAT_MAX} characters.`);
  if (noWhat) problems.what = noWhat;
  const audience = basics.audience ? text(input?.audience) : "";
  const noAudience = basics.audience ? missing(audience, AUDIENCE_MAX, "Say who it is for.", `Say who it is for, in up to ${AUDIENCE_MAX} characters.`) : null;
  if (noAudience) problems.audience = noAudience;
  const day = basics.date ? text(input?.date) : "";
  if (day || basics.dateNeeded) {
    if (!isDay(day) || day > addDays(today, 3 * 365)) problems.date = newForm ? "Choose a date." : "Choose a date, or say there isn’t one.";
    else if (day < today && day !== keep) problems.date = "Choose today or a later day.";
  }
  const note = text(input?.note);
  if (note.length > REQUEST_NOTE_MAX) problems.note = `Keep the note under ${REQUEST_NOTE_MAX} characters.`;
  // Where nothing asked when, the date says what there is to say.
  const when: RequestWhen = basics.when ? chosen : newForm ? (day ? "date" : "unsure") : chosen;
  const told = cleanAnswers(input?.answers, when, spotsSent(input), { today, kept });
  return { values: { what, audience, onDate: when === "date" && day ? day : null, details: note, answers: told.answers }, problems: { ...problems, ...told.problems } };
}
