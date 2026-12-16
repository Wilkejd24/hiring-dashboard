/**
 * Template fill-ins (E05-REQ-02, 04, D4, AD-26). Pure and client-safe. A
 * fill-in is matched by its exact text inside braces, case-sensitive.
 */

export const FILL_INS = ["{first name}", "{full name}", "{role title}", "{sender name}", "{start date}", "{welcome link}"] as const;
export type FillIn = (typeof FILL_INS)[number];

/** Epic 8 (E08-REQ-58): only the Welcome email knows these two; any other message leaves them unfilled, so they are caught before sending. */
export type WelcomeFillIn = "{start date}" | "{welcome link}";
export type FillInValues = Record<Exclude<FillIn, WelcomeFillIn>, string> & Partial<Record<WelcomeFillIn, string>>;

/** The values for one candidate, role and sender: `{first name}` is the first word of the person's name. */
export function fillInValues(input: { personName: string; roleTitle: string; senderName: string; startDate?: string; welcomeLink?: string }): FillInValues {
  const fullName = input.personName.trim();
  return {
    "{first name}": fullName.split(/\s+/)[0] ?? fullName,
    "{full name}": fullName,
    "{role title}": input.roleTitle.trim(),
    "{sender name}": input.senderName.trim(),
    ...(input.startDate !== undefined ? { "{start date}": input.startDate } : {}),
    ...(input.welcomeLink !== undefined ? { "{welcome link}": input.welcomeLink } : {}),
  };
}

/** Replaces every allowed fill-in in `text`; anything else in braces is left as it is. */
export function fillTemplate(text: string, values: FillInValues): string {
  return text.replace(/\{[^{}\n]*\}/g, (token) => ((FILL_INS as readonly string[]).includes(token) ? (values[token as FillIn] ?? token) : token));
}

/**
 * E05-REQ-04: every `{…}` still in the text, in order, without repeats: an
 * allowed fill-in left in, or a mistyped one (`{First name}`). Text in braces
 * longer than 40 characters is not taken for a fill-in.
 */
export function unfilledFillIns(text: string): string[] {
  const found = text.match(/\{[^{}\n]{1,40}\}/g) ?? [];
  return [...new Set(found)];
}

/** E05-REQ-21: what each fill-in becomes when a message is drafted, shown beside the template editor. */
export const FILL_IN_MEANINGS: Readonly<Record<FillIn, string>> = {
  "{first name}": "The candidate's first name (the first word of their name)",
  "{full name}": "The candidate's full name",
  "{role title}": "The role's title when the message is drafted",
  "{sender name}": "Your name, or the name of whoever sends the message",
  "{start date}": "The new hire's start date (the Welcome email only)",
  "{welcome link}": "The new hire's private welcome link (the Welcome email only)",
};

/**
 * E05-REQ-22: every `{…}` in a template that is not an allowed fill-in, in
 * order, without repeats (`{nickname}`, `{First name}`). Same matching as
 * `unfilledFillIns`.
 */
export function unknownFillIns(text: string): string[] {
  return unfilledFillIns(text).filter((token) => !(FILL_INS as readonly string[]).includes(token));
}
