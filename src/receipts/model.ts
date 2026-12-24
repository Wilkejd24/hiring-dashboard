/** Values the receipt module's tables, rules and pages share. No imports, so client code may use it. */

/** Who the module is open to (Settings → Receipts). It starts at nobody. */
export const receiptsOpenTo = ["nobody", "admins", "everyone"] as const;
export type ReceiptsOpenTo = (typeof receiptsOpenTo)[number];

/** A receipt: to hand in, handed in, paid back (own money) or done (church card). */
export const receiptStates = ["to_hand_in", "handed_in", "paid_back", "done"] as const;
export type ReceiptState = (typeof receiptStates)[number];

/** A trip is always the person's own money, so it is never "done". */
export const tripStates = ["to_hand_in", "handed_in", "paid_back"] as const;
export type TripState = (typeof tripStates)[number];

export const paidByValues = ["own", "church_card"] as const;
export type PaidBy = (typeof paidByValues)[number];

export const readingStates = ["pending", "ok", "failed", "skipped"] as const;
export type ReadingState = (typeof readingStates)[number];

export const receiptFileKinds = ["image", "pdf"] as const;
export type ReceiptFileKind = (typeof receiptFileKinds)[number];

export const handInStates = ["open", "finished", "taken_back"] as const;
export type HandInState = (typeof handInStates)[number];

/** How often the IRS mileage rate is asked about, in months. */
export const RATE_CHECK_MONTHS = [1, 3, 6] as const;
export const DEFAULT_RATE_CHECK_MONTHS = 1;

export const ACCOUNT_NAME_MAX = 200;
export const ACCOUNT_GROUP_MAX = 200;
export const ACCOUNT_NUMBER_MAX = 20;
/** Account numbers are text: the chart holds values like "5050.1". */
export const ACCOUNT_NUMBER = /^\d+(\.\d+)?$/;
export const CHART_YEAR_MIN = 2000;
export const CHART_YEAR_MAX = 2100;
/** The most text one import may hold. */
export const IMPORT_MAX_CHARS = 200_000;
