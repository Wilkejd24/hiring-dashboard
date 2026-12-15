/**
 * Template fill-ins (E05-REQ-02, 04, D4, AD-26). Pure and client-safe. A
 * fill-in is matched by its exact text inside braces, case-sensitive.
 */

export const FILL_INS = ["{first name}", "{full name}", "{role title}", "{sender name}"] as const;
export type FillIn = (typeof FILL_INS)[number];

export type FillInValues = Record<FillIn, string>;

/** The values for one candidate, role and sender: `{first name}` is the first word of the person's name. */
export function fillInValues(input: { personName: string; roleTitle: string; senderName: string }): FillInValues {
  const fullName = input.personName.trim();
  return {
    "{first name}": fullName.split(/\s+/)[0] ?? fullName,
    "{full name}": fullName,
    "{role title}": input.roleTitle.trim(),
    "{sender name}": input.senderName.trim(),
  };
}

/** Replaces every allowed fill-in in `text`; anything else in braces is left as it is. */
export function fillTemplate(text: string, values: FillInValues): string {
  return text.replace(/\{[^{}\n]*\}/g, (token) => ((FILL_INS as readonly string[]).includes(token) ? values[token as FillIn] : token));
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
};

/**
 * E05-REQ-22: every `{…}` in a template that is not an allowed fill-in, in
 * order, without repeats (`{nickname}`, `{First name}`). Same matching as
 * `unfilledFillIns`.
 */
export function unknownFillIns(text: string): string[] {
  return unfilledFillIns(text).filter((token) => !(FILL_INS as readonly string[]).includes(token));
}
