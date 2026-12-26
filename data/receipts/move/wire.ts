/**
 * Moving from the old receipt app (story 21.6): what the browser reads out of a backup and sends. Only these fields
 * ever leave the backup: no passwords, tokens, share keys, sign-in attempts, report addresses or saved filters.
 * The server checks every one again (`schema.ts` here) and works out what each becomes (`mapping.ts`).
 * No imports: client code uses it.
 */

export type OldAccount = { id: string; year: number; number: string; name: string; group: string | null; sort: number; archivedAt: string | null; createdAt: string | null };
export type OldRate = { id: string; from: string; to: string | null; rate: number };
export type OldPlace = { label: string; lat: number; lon: number };

/** What belongs to everyone. */
export type OldShared = { accounts: OldAccount[]; rates: OldRate[]; church: OldPlace | null };

export type FileVariant = "original" | "readable" | "thumbnail";
export const FILE_VARIANTS: readonly FileVariant[] = ["original", "readable", "thumbnail"];

export type OldFile = {
  id: string;
  position: number;
  kind: string;
  mime: string;
  pages: number | null;
  /** What the old app recorded for the original. */
  sha256: string | null;
  createdAt: string | null;
  /** The size of each copy the backup really holds; null when it is missing. */
  has: Record<FileVariant, number | null>;
};

export type OldReceipt = {
  id: string;
  name: string;
  vendor: string;
  vendorNormalized: string;
  date: string | null;
  subtotalCents: number | null;
  taxCents: number | null;
  tipCents: number | null;
  totalCents: number | null;
  currency: string | null;
  paymentMethod: string | null;
  cardLast4: string | null;
  purpose: string;
  reimbursable: boolean;
  status: string;
  submittedAt: string | null;
  reimbursedAt: string | null;
  exportedAt: string | null;
  readingStatus: string | null;
  confidence: Record<string, unknown> | null;
  totalsDifferenceCents: number | null;
  draft: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  splits: { accountId: string | null; amountCents: number | null; note: string | null }[];
  lines: { description: string; quantity: number | null; amountCents: number | null }[];
  files: OldFile[];
};

export type OldTripEnds = {
  fromLabel: string | null;
  fromLat: number | null;
  fromLon: number | null;
  toLabel: string | null;
  toLat: number | null;
  toLon: number | null;
};

export type OldTrip = OldTripEnds & { id: string; date: string; miles: number; roundTrip: boolean; purpose: string; createdAt: string | null };
export type OldUsualTrip = OldTripEnds & { id: string; label: string; miles: number; roundTrip: boolean; purpose: string };
export type OldChoice = { id: string; receiptId: string | null; vendorNormalized: string; suggestedAccountId: string | null; chosenAccountId: string; createdAt: string | null };
export type OldSettings = { roleTitle: string; homeLabel: string | null; homeLat: number | null; homeLon: number | null; homePrecision: string | null };

export type OldPerson = {
  id: string;
  name: string;
  email: string | null;
  disabled: boolean;
  settings: OldSettings | null;
  receipts: OldReceipt[];
  trips: OldTrip[];
  usualTrips: OldUsualTrip[];
  choices: OldChoice[];
};

export type OldData = { shared: OldShared; people: OldPerson[] };

/** An unfinished upload the old app never showed again: no file, no vendor, no date and no total. It is left behind. */
export const isEmptyDraft = (r: OldReceipt) => r.draft && r.status === "unsubmitted" && !r.vendor.trim() && r.date === null && r.totalCents === null && r.files.length === 0;

/** Trips added to the old app up to this church day had all been handed in (the hiring manager, 2026-12-24). */
export const TRIPS_HANDED_IN_THROUGH = "2026-12-24";

/** The most one request may hold. */
export const MOVE_REQUEST_MAX_CHARS = 8 * 1024 * 1024;
export const MOVE_READABLE_MAX_BYTES = 8 * 1024 * 1024;
export const MOVE_THUMBNAIL_MAX_BYTES = 1024 * 1024;

/** How many moved files one request opens and checks: a Worker reads a few files a request. */
export const VERIFY_AT_ONCE = 10;
