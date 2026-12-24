import { createHash } from "node:crypto";
import { churchDate } from "../../core/church-date";
import { isDate } from "../mileage";
import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER, ACCOUNT_NUMBER_MAX, CHART_YEAR_MAX, CHART_YEAR_MIN, RECEIPT_FILE_MAX_BYTES, type PaidBy, type ReadingState, type ReceiptFileKind, type ReceiptState, type TripState } from "../model";
import { formatCents } from "../money";
import {
  isEmptyDraft,
  MOVE_READABLE_MAX_BYTES,
  MOVE_THUMBNAIL_MAX_BYTES,
  TRIPS_HANDED_IN_THROUGH,
  type FileVariant,
  type OldAccount,
  type OldFile,
  type OldRate,
  type OldReceipt,
  type OldSettings,
  type OldTrip,
  type OldTripEnds,
} from "./wire";

/**
 * What each thing in the old receipt app becomes in the portal (story 21.6). Pure functions: the check before moving
 * and the move itself use the same ones. A value that does not fit is never guessed: it is left empty and named.
 */

/** Every id the move makes starts with this, so what it made can be told apart. */
export const MOVE_ID_PREFIX = "6d6f7665-";

/** The same id for the same old record every time, so a second run changes nothing. */
export function moveId(kind: string, oldId: string): string {
  const h = createHash("sha256").update(`receipt-move:${kind}:${oldId}`).digest("hex");
  return `${MOVE_ID_PREFIX}${h.slice(0, 4)}-8${h.slice(4, 7)}-${"89ab"[parseInt(h[7]!, 16) % 4]}${h.slice(8, 11)}-${h.slice(11, 23)}`;
}

const time = (value: string | null): Date | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100 ? null : d;
};

const day = (value: string | null) => (value && isDate(value) && value >= "2000-01-01" && value <= "2100-12-31" ? value : null);
const INT_MAX = 2_147_483_647;

/** How a problem names a receipt. Shown on the screen only, never logged. */
export function receiptName(r: Pick<OldReceipt, "vendor" | "date" | "totalCents">): string {
  const amount = r.totalCents === null ? "no total" : formatCents(Math.round(r.totalCents));
  return `${r.vendor.trim() || "Receipt with no vendor"} (${r.date ?? "no date"}, ${amount})`;
}

export type MovedReceipt = {
  oldId: string;
  name: string;
  vendor: string;
  vendorNormalized: string;
  date: string | null;
  subtotalCents: number | null;
  taxCents: number | null;
  tipCents: number | null;
  totalCents: number | null;
  currency: string;
  paymentMethod: string | null;
  cardLast4: string | null;
  purpose: string;
  paidBy: PaidBy;
  state: ReceiptState;
  readingState: ReadingState;
  confidence: Record<string, unknown> | null;
  flags: unknown[] | null;
  draft: boolean;
  handedInAt: Date | null;
  finishedAt: Date | null;
  exportedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MovedSplit = { accountId: string | null; amountCents: number | null; note: string | null };
export type MovedLine = { description: string; quantity: number | null; amountCents: number | null };

/** `accountFor` gives the portal's account for an old one, or null when it cannot move. */
export function mapReceipt(r: OldReceipt, accountFor: (oldId: string) => string | null, now: Date = new Date()): { row: MovedReceipt; splits: MovedSplit[]; lines: MovedLine[]; problems: string[] } {
  const name = receiptName(r);
  const problems: string[] = [];
  const say = (what: string) => problems.push(`${name}: ${what}`);

  const money = (value: number | null, label: string): number | null => {
    if (value === null) return null;
    if (!Number.isFinite(value) || Math.abs(value) > INT_MAX) {
      say(`the ${label} is too large to keep, so it moves with no ${label}.`);
      return null;
    }
    if (!Number.isInteger(value)) say(`the ${label} has part of a cent, so it is rounded to the cent.`);
    return Math.round(value);
  };

  const date = day(r.date);
  if (r.date && !date) say("the date is not a real date, so it moves with no date.");
  const card = r.cardLast4 && /^[0-9]{4}$/.test(r.cardLast4) ? r.cardLast4 : null;
  if (r.cardLast4 && !card) say("the card digits are not four numbers, so they are left out.");
  const currency = r.currency && /^[A-Z]{3}$/.test(r.currency) ? r.currency : "USD";
  if (currency !== "USD") say(`it is in ${currency}, and the portal shows amounts as dollars.`);

  const paidBy: PaidBy = r.reimbursable ? "own" : "church_card";
  const submitted = r.status === "submitted";
  const reimbursed = r.status === "reimbursed";
  if (!submitted && !reimbursed && r.status !== "unsubmitted") say("its status is not one the old app uses, so it moves as to hand in.");
  const state: ReceiptState = reimbursed ? (paidBy === "own" ? "paid_back" : "done") : submitted ? "handed_in" : "to_hand_in";
  const draft = r.draft && state === "to_hand_in";
  if (r.draft && !draft) say("it was unfinished but already handed in, so it moves as finished.");

  const createdAt = time(r.createdAt) ?? now;
  const changedAt = time(r.updatedAt) ?? createdAt;
  const handedInAt = state === "to_hand_in" ? null : (time(r.submittedAt) ?? time(r.reimbursedAt) ?? changedAt);
  const finishedAt = reimbursed ? (time(r.reimbursedAt) ?? changedAt) : null;

  const totalCents = money(r.totalCents, "total");
  if (state === "handed_in" && totalCents === null) say("it was handed in with no total, so Finance shows $0.00 for it.");

  const splits = r.splits.map((s) => {
    const accountId = s.accountId ? accountFor(s.accountId) : null;
    if (s.accountId && !accountId) say("one of its accounts cannot move, so that part has no account.");
    // The old app left a single account's amount empty; the portal stores the whole total there.
    const amountCents = r.splits.length === 1 ? totalCents : money(s.amountCents, "split amount");
    return { accountId, amountCents, note: s.note };
  });

  return {
    row: {
      oldId: r.id,
      name: r.name,
      vendor: r.vendor,
      vendorNormalized: r.vendorNormalized,
      date,
      subtotalCents: money(r.subtotalCents, "subtotal"),
      taxCents: money(r.taxCents, "tax"),
      tipCents: money(r.tipCents, "tip"),
      totalCents,
      currency,
      paymentMethod: r.paymentMethod,
      cardLast4: card,
      purpose: r.purpose,
      paidBy,
      state,
      // Never "pending" or "failed": the portal would send those to be read.
      readingState: r.readingStatus === "ok" ? "ok" : "skipped",
      confidence: r.confidence,
      flags: r.totalsDifferenceCents === null ? null : [{ totalsDifference: Math.round(r.totalsDifferenceCents), modelAccounts: [] }],
      draft,
      handedInAt,
      finishedAt,
      exportedAt: time(r.exportedAt),
      // Both the old creation time: a change made in the portal moves `updatedAt`, and only that.
      createdAt,
      updatedAt: createdAt,
    },
    splits,
    lines: r.lines.map((l) => ({ description: l.description, quantity: l.quantity, amountCents: money(l.amountCents, "line amount") })),
    problems,
  };
}

/** Which copy in the backup fills which place in the portal. */
export type Slots = Partial<Record<FileVariant, FileVariant>>;
export type MovedFile = { oldId: string; position: number; kind: ReceiptFileKind; pages: number | null; createdAt: Date | null; slots: Slots | null; problems: string[] };

export function mapFile(f: OldFile, receiptLabel: string): MovedFile {
  const problems: string[] = [];
  const say = (what: string) => problems.push(`${receiptLabel}: ${what}`);
  let kind: ReceiptFileKind = f.kind === "pdf" ? "pdf" : "image";
  const fits = (size: number | null, max: number): size is number => size !== null && size > 0 && size <= max;
  const base = { oldId: f.id, position: f.position, pages: f.pages !== null && Number.isInteger(f.pages) && f.pages > 0 && f.pages < 100_000 ? f.pages : null, createdAt: time(f.createdAt) };

  let original: FileVariant = "original";
  if (!fits(f.has.original, RECEIPT_FILE_MAX_BYTES)) {
    if (f.has.original !== null && f.has.original > RECEIPT_FILE_MAX_BYTES) {
      say("a file is larger than the 25 MB limit, so it does not move. The receipt still does.");
      return { ...base, kind, slots: null, problems };
    }
    if (!fits(f.has.readable, MOVE_READABLE_MAX_BYTES)) {
      say("a file is missing from the backup. The receipt moves without it.");
      return { ...base, kind, slots: null, problems };
    }
    say(kind === "pdf" ? "the PDF is missing from the backup. The picture of its first page moves in its place." : "the original photo is missing from the backup. The readable copy moves in its place.");
    original = "readable";
    kind = "image";
  }

  const slots: Slots = { original };
  // A PDF's "readable copy" is a picture of its pages; the portal draws the PDF itself.
  if (kind === "image" && fits(f.has.readable, MOVE_READABLE_MAX_BYTES)) slots.readable = "readable";
  if (fits(f.has.thumbnail, MOVE_THUMBNAIL_MAX_BYTES)) slots.thumbnail = "thumbnail";
  return { ...base, kind, slots, problems };
}

export type MovedTrip = {
  oldId: string;
  date: string;
  miles: number;
  roundTrip: boolean;
  purpose: string;
  fromLabel: string | null;
  fromLat: number | null;
  fromLon: number | null;
  toLabel: string | null;
  toLat: number | null;
  toLon: number | null;
  state: TripState;
  createdAt: Date;
  updatedAt: Date;
};

/** A street address kept as "home" is private: it is stored as the word, with no point. A town is an ordinary name. */
function ends(t: OldTripEnds, settings: OldSettings | null) {
  const home = settings?.homePrecision === "address" ? settings.homeLabel?.trim().toLowerCase() : undefined;
  const end = (label: string | null, lat: number | null, lon: number | null) => {
    const l = label?.trim() || null;
    if (l && (l.toLowerCase() === "home" || l.toLowerCase() === home)) return { label: "Home", lat: null, lon: null };
    const point = l !== null && lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    return { label: l, lat: point ? lat : null, lon: point ? lon : null };
  };
  const from = end(t.fromLabel, t.fromLat, t.fromLon);
  const to = end(t.toLabel, t.toLat, t.toLon);
  return { fromLabel: from.label, fromLat: from.lat, fromLon: from.lon, toLabel: to.label, toLat: to.lat, toLon: to.lon };
}

const goodMiles = (miles: number) => Number.isInteger(miles) && miles > 0 && miles <= INT_MAX / 2;

export function mapTrip(t: OldTrip, settings: OldSettings | null, now: Date = new Date()): { row: MovedTrip | null; problems: string[] } {
  const name = `Trip on ${t.date}`;
  const date = day(t.date);
  if (!date) return { row: null, problems: [`${name}: the date is not a real date, so it does not move.`] };
  if (!goodMiles(t.miles)) return { row: null, problems: [`${name}: the miles are not a number above zero, so it does not move.`] };
  const added = time(t.createdAt);
  // With no record of when it was added, its own date stands in.
  const addedDay = added ? churchDate(added) : date;
  const createdAt = added ?? now;
  return {
    row: {
      oldId: t.id,
      date,
      miles: t.miles,
      roundTrip: t.roundTrip,
      purpose: t.purpose,
      ...ends(t, settings),
      state: addedDay <= TRIPS_HANDED_IN_THROUGH ? "handed_in" : "to_hand_in",
      createdAt,
      updatedAt: createdAt,
    },
    problems: [],
  };
}

export function mapUsualTrip(t: OldTripEnds & { id: string; label: string; miles: number; roundTrip: boolean; purpose: string }, settings: OldSettings | null) {
  if (!t.label.trim() || !goodMiles(t.miles)) return { row: null, problems: [`Usual trip "${t.label}": it has no name or no miles, so it does not move.`] };
  return { row: { oldId: t.id, label: t.label.trim(), miles: t.miles, roundTrip: t.roundTrip, purpose: t.purpose, ...ends(t, settings) }, problems: [] };
}

/** One hand-in for each church day something still waiting was submitted. */
export function handInDays(rows: Pick<MovedReceipt, "oldId" | "state" | "handedInAt">[]): { day: string; handedInAt: Date; oldIds: string[] }[] {
  const days = new Map<string, { day: string; handedInAt: Date; oldIds: string[] }>();
  for (const r of rows) {
    if (r.state !== "handed_in" || !r.handedInAt) continue;
    const key = churchDate(r.handedInAt);
    const found = days.get(key);
    if (!found) days.set(key, { day: key, handedInAt: r.handedInAt, oldIds: [r.oldId] });
    else {
      found.oldIds.push(r.oldId);
      if (r.handedInAt < found.handedInAt) found.handedInAt = r.handedInAt;
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

type PortalAccount = { id: string; year: number; number: string; name: string };

/** Only missing accounts are added; what the portal has is never changed, and a different name is named. */
export function planAccounts(old: OldAccount[], existing: PortalAccount[], moved: ReadonlyMap<string, string> = new Map()) {
  const have = new Map(existing.map((a) => [`${a.year} ${a.number}`, a]));
  const add: OldAccount[] = [];
  const targets = new Map<string, string>();
  const problems: string[] = [];
  for (const a of old) {
    const before = moved.get(a.id);
    if (before) {
      targets.set(a.id, before);
      continue;
    }
    const number = a.number.trim();
    const found = have.get(`${a.year} ${number}`);
    if (found) {
      targets.set(a.id, found.id);
      if (found.name.trim() !== a.name.trim()) problems.push(`Account ${number} (${a.year}) is "${found.name}" in the portal and "${a.name}" in the old app. The portal's name stays.`);
      continue;
    }
    const usable =
      ACCOUNT_NUMBER.test(number) && number.length <= ACCOUNT_NUMBER_MAX && a.name.trim() !== "" && a.name.length <= ACCOUNT_NAME_MAX && (a.group?.length ?? 0) <= ACCOUNT_GROUP_MAX && Number.isInteger(a.year) && a.year >= CHART_YEAR_MIN && a.year <= CHART_YEAR_MAX;
    if (!usable) {
      problems.push(`Account ${a.number} "${a.name}" (${a.year}) is not one the portal can hold, so it is not added. Receipts under it move with no account.`);
      continue;
    }
    const added = { ...a, number };
    add.push(added);
    targets.set(a.id, moveId("account", a.id));
    have.set(`${a.year} ${number}`, { id: targets.get(a.id)!, year: a.year, number, name: a.name });
  }
  return { add, targets, problems };
}

/** A rate is added only where no rate of the portal covers any of its days. */
export function planRates(old: OldRate[], existing: { startsOn: string; endsOn: string | null; rate: number }[], moved: ReadonlySet<string> = new Set()) {
  const taken = existing.map((r) => ({ from: r.startsOn, to: r.endsOn, rate: r.rate }));
  const add: OldRate[] = [];
  const problems: string[] = [];
  for (const r of old) {
    if (moved.has(r.id)) continue;
    const to = r.to || null;
    const span = `${r.from} to ${to ?? "no end"}`;
    if (!day(r.from) || (to !== null && (!day(to) || to < r.from)) || !Number.isInteger(r.rate) || r.rate <= 0 || r.rate >= 100_000) {
      problems.push(`The mileage rate for ${span} is not a real rate, so it is not added.`);
      continue;
    }
    if (taken.some((t) => t.from === r.from && t.to === to && t.rate === r.rate)) continue;
    if (taken.some((t) => r.from <= (t.to ?? "9999-12-31") && t.from <= (to ?? "9999-12-31"))) {
      problems.push(`The old app's mileage rate for ${span} differs from the portal's for some of those days. The portal's rates stay.`);
      continue;
    }
    add.push({ ...r, to });
    taken.push({ from: r.from, to, rate: r.rate });
  }
  return { add, problems };
}

export type PortalPerson = { homeLabel: string | null; areaLabel: string | null; roleTitle: string } | null;

/** The person's saved place and role title, each only where the portal has none. */
export function mapSettings(old: OldSettings | null, existing: PortalPerson) {
  if (!old) return {};
  const patch: { homeLabel?: string; homeLat?: number; homeLon?: number; areaLabel?: string; areaLat?: number; areaLon?: number; roleTitle?: string } = {};
  const { homeLabel: label, homeLat: lat, homeLon: lon } = old;
  if (label && lat !== null && lon !== null) {
    if (old.homePrecision === "address") {
      if (!existing?.homeLabel) Object.assign(patch, { homeLabel: label, homeLat: lat, homeLon: lon });
    } else if (!existing?.areaLabel) Object.assign(patch, { areaLabel: label, areaLat: lat, areaLon: lon });
  }
  if (old.roleTitle.trim() && !existing?.roleTitle) patch.roleTitle = old.roleTitle.trim();
  return patch;
}

export type YearTotals = { year: string; receipts: number; cents: number; trips: number; miles: number; files: number };

export const NO_DATE = "No date";

/** Newest year first, "No date" last. */
export function yearTotals(receipts: { date: string | null; cents: number | null; files: number }[], trips: { date: string; miles: number; roundTrip: boolean }[]): YearTotals[] {
  const years = new Map<string, YearTotals>();
  const at = (date: string | null) => {
    const year = date && isDate(date) ? date.slice(0, 4) : NO_DATE;
    let found = years.get(year);
    if (!found) years.set(year, (found = { year, receipts: 0, cents: 0, trips: 0, miles: 0, files: 0 }));
    return found;
  };
  for (const r of receipts) {
    const y = at(r.date);
    y.receipts++;
    y.cents += r.cents ?? 0;
    y.files += r.files;
  }
  for (const t of trips) {
    const y = at(t.date);
    y.trips++;
    y.miles += t.miles * (t.roundTrip ? 2 : 1);
  }
  return [...years.values()].sort((a, b) => Number(a.year === NO_DATE) - Number(b.year === NO_DATE) || b.year.localeCompare(a.year));
}

/** The backup's own rows added up, before any of them is mapped: the figures the move is compared with. */
export function oldTotals(person: { receipts: OldReceipt[]; trips: OldTrip[] }): YearTotals[] {
  return yearTotals(
    person.receipts.filter((r) => !isEmptyDraft(r)).map((r) => ({ date: r.date, cents: r.totalCents, files: r.files.length })),
    person.trips,
  );
}
