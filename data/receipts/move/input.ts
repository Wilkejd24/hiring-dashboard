/**
 * The server's own check of what the browser sent from a backup (story 21.6). Shapes and sizes only: what each value
 * becomes, and whether the database can hold it, is `mapping.ts`. No total from the browser is ever taken.
 */
import * as z from "zod";
import type { OldPerson, OldShared } from "./wire";

const id = z.string().min(1).max(100);
const text = z.string().max(20_000);
const maybe = text.nullable();
const n = z.number();
const num = n.nullable();
const list = <S extends z.ZodType>(of: S, max: number) => z.array(of).max(max);

const file = z.object({
  id,
  position: n.int().min(-1_000_000).max(1_000_000),
  kind: text,
  mime: text,
  pages: num,
  sha256: maybe,
  createdAt: maybe,
  has: z.object({ original: num, readable: num, thumbnail: num }),
});

const receipt = z.object({
  id,
  name: text,
  vendor: text,
  vendorNormalized: text,
  date: maybe,
  subtotalCents: num,
  taxCents: num,
  tipCents: num,
  totalCents: num,
  currency: maybe,
  paymentMethod: maybe,
  cardLast4: maybe,
  purpose: text,
  reimbursable: z.boolean(),
  status: text,
  submittedAt: maybe,
  reimbursedAt: maybe,
  exportedAt: maybe,
  readingStatus: maybe,
  confidence: z.record(z.string(), z.unknown()).nullable(),
  totalsDifferenceCents: num,
  draft: z.boolean(),
  createdAt: maybe,
  updatedAt: maybe,
  splits: list(z.object({ accountId: id.nullable(), amountCents: num, note: maybe }), 100),
  lines: list(z.object({ description: text, quantity: num, amountCents: num }), 1000),
  files: list(file, 100),
});

const ends = { fromLabel: maybe, fromLat: num, fromLon: num, toLabel: maybe, toLat: num, toLon: num };
const trip = z.object({ ...ends, id, date: text, miles: n, roundTrip: z.boolean(), purpose: text, createdAt: maybe });
const usual = z.object({ ...ends, id, label: text, miles: n, roundTrip: z.boolean(), purpose: text });

export const sharedSchema: z.ZodType<OldShared> = z.object({
  accounts: list(z.object({ id, year: n, number: text, name: text, group: maybe, sort: n.int().min(-1_000_000).max(1_000_000), archivedAt: maybe, createdAt: maybe }), 5000),
  rates: list(z.object({ id, from: text, to: maybe, rate: n }), 500),
  church: z.object({ label: z.string().min(1).max(200), lat: n.min(-90).max(90), lon: n.min(-180).max(180) }).nullable(),
});

export const personSchema: z.ZodType<OldPerson> = z.object({
  id,
  name: text,
  email: maybe,
  disabled: z.boolean(),
  settings: z.object({ roleTitle: z.string().max(200), homeLabel: z.string().max(200).nullable(), homeLat: num, homeLon: num, homePrecision: maybe }).nullable(),
  receipts: list(receipt, 20_000),
  trips: list(trip, 50_000),
  usualTrips: list(usual, 1000),
  choices: list(z.object({ id, receiptId: id.nullable(), vendorNormalized: text, suggestedAccountId: id.nullable(), chosenAccountId: id, createdAt: maybe }), 50_000),
});
