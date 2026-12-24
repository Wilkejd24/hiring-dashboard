/**
 * Story 20.4, "A quick word": the two questions and their limits. No database or Node imports, so the hire's card,
 * the staff card and the server share it.
 */

export const quickWordKeys = ["before", "since"] as const;
export type QuickWordKey = (typeof quickWordKeys)[number];

export const QUICK_WORD_QUESTIONS: Record<QuickWordKey, string> = {
  before: "How do you feel about starting?",
  since: "How is it going so far?",
};

export const QUICK_WORD_MAX = 500;
export const QUICK_WORD_TOO_LONG = `Keep it to ${QUICK_WORD_MAX} characters or fewer.`;
export const QUICK_WORD_EMPTY = "Write a few words first.";

/** Before the start date they are asked about starting; from it on, how it is going. Church-time `YYYY-MM-DD`. */
export const quickWordKeyFor = (today: string, startDate: string): QuickWordKey => (today < startDate ? "before" : "since");
