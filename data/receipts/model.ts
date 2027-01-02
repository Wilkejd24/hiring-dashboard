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

/** Story 21.10: while Finance is not in use, what it finished shows as handed in. */
export const shownState = <S extends (typeof receiptStates)[number]>(state: S, financeInUse: boolean) =>
  !financeInUse && (state === "paid_back" || state === "done") ? ("handed_in" as const) : state;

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

/** The limits of adding a receipt (story 21.2). The browser checks what it can; the server checks all of them. */
export const RECEIPT_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const RECEIPT_READABLE_MAX_BYTES = 4 * 1024 * 1024;
export const RECEIPT_THUMBNAIL_MAX_BYTES = 512 * 1024;
export const RECEIPT_MAX_FILES = 8;
export const RECEIPT_FULL = `A receipt holds up to ${RECEIPT_MAX_FILES} files.`;
/** A readable copy is at most this long on its longer side and this many pixels in all (about 2,450 image tokens). */
export const RECEIPT_READABLE_LONG_EDGE = 2400;
export const RECEIPT_READABLE_PIXELS = 1600 * 1200;
export const RECEIPT_THUMBNAIL_LONG_EDGE = 400;
/**
 * The copy a PDF prints (story 21.12): the readable copy's own size, so small and faded text stays as sharp, saved at a
 * lower JPEG quality, about half the bytes.
 */
export const RECEIPT_PRINT_QUALITY = 0.6;
export const RECEIPT_PRINT_MAX_BYTES = 2 * 1024 * 1024;
/** Where a readable copy's print copy is stored, if it has one. No column: a photo without one is printed from its readable copy. */
export const printKeyOf = (readableKey: string) => readableKey.replace(/^receipts\//, "print/");
/** PDF pages, and PDF bytes, that one reading takes. A longer or larger one is kept and filled in by hand. */
export const RECEIPT_READ_PDF_PAGES = 10;
export const RECEIPT_READ_PDF_BYTES = 10 * 1024 * 1024;
/** Readings one person may start in 24 hours: far more than normal use. */
export const RECEIPT_READS_PER_DAY = 100;

export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/heic,image/heif,.heic,.heif,application/pdf";
export const RECEIPT_WRONG_TYPE = "Not a JPEG, PNG, HEIC or PDF file.";
export const RECEIPT_TOO_LARGE = "Larger than the 25 MB limit.";

export const VENDOR_MAX = 200;
export const PURPOSE_MAX = 1000;
export const PAYMENT_MAX = 60;
export const SPLIT_MAX = 10;
