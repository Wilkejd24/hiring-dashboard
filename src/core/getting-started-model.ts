/** "Getting started" (story 19.10): the names of what is kept for each person. No database: client code may use it. */

export const stepKeys = ["phone", "receipt", "trip", "hand-in"] as const;
export type StepKey = (typeof stepKeys)[number];

/** Besides the steps: the card on Home hidden, "You're all set" read, and the offer of a module answered. */
export const answerKeys = ["card", "all-set", "offer:receipts"] as const;
export type AnswerKey = (typeof answerKeys)[number];

export type ProgressItem = StepKey | AnswerKey;

/** An answer is always `done`; only a step can be skipped. */
export const progressStates = ["done", "skipped"] as const;
export type ProgressState = (typeof progressStates)[number];

export type Progress = Partial<Record<ProgressItem, ProgressState>>;
