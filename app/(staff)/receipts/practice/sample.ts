import type { ReceiptListRow, ReceiptView, SaveReceiptInput } from "@/data/access/receipts-add";
import type { HandInScreen } from "@/data/access/receipts-hand-in";
import type { FoundPlace, Mileage } from "@/data/access/receipts-mileage";
import { parseCents } from "@/data/receipts/money";
import type { TripInput } from "@/data/receipts/trip-model";

/**
 * Story 19.10: the made-up receipt and trip of practice. Every place, account and amount is invented. The ids are words
 * and never real ids, so even a request that slipped through would find nothing.
 */

const ID = "practice";
const VENDOR = "Maple Diner";
const TOTAL = 4188;
const FROM = "Church";
const TO = "Lakeside Camp";
const MILES = 6.2;
/** Ten-thousandths of a dollar a mile. */
const RATE = 7000;

/** Two days before today, so it reads like a receipt from this week. */
export const sampleDay = (today: string) => new Date(Date.parse(`${today}T00:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);

const accountsFor = (day: string) =>
  [
    ["5410", "Hospitality"],
    ["5420", "Supplies"],
    ["5430", "Books and study"],
    ["5440", "Events"],
  ].map(([number, name], position) => ({ id: `${ID}-${number}`, year: Number(day.slice(0, 4)), number: number!, name: name!, group: null, position, retired: false }));

export function sampleReceipt(day: string): ReceiptView {
  const accounts = accountsFor(day);
  return {
    id: ID,
    vendor: VENDOR,
    date: day,
    totalCents: TOTAL,
    taxCents: 388,
    tipCents: null,
    paymentMethod: null,
    cardLast4: null,
    purpose: "",
    paidBy: "own",
    state: "to_hand_in",
    handedInDay: null,
    sentBackNote: null,
    draft: true,
    reading: "ok",
    canRead: false,
    stamp: ID,
    confidence: { vendor: "high", date: "high", total: "high", tax: "high" },
    totalsDifferenceCents: null,
    files: [{ id: ID, kind: "image", mediaType: "image/svg+xml", hasReadable: false, pages: null }],
    splits: [],
    lines: [
      { description: "Soup", quantity: 2, amountCents: 1400 },
      { description: "Sandwich", quantity: 2, amountCents: 2400 },
    ],
    years: [accounts[0]!.year],
    accounts,
    history: [],
    usage: [],
    modelNumbers: [],
    sameFile: null,
    sameReceipt: null,
  };
}

/** What was filled in, as the row it would be in My receipts. */
export function savedRow(input: SaveReceiptInput, day: string): ReceiptListRow {
  const accounts = accountsFor(day);
  return {
    id: ID,
    vendor: input.vendor,
    date: input.date || null,
    totalCents: parseCents(input.total),
    state: "to_hand_in",
    draft: false,
    paidBy: input.paidBy,
    reading: "ok",
    purpose: input.purpose,
    paymentMethod: input.paymentMethod || null,
    handedInDay: null,
    sentBackNote: null,
    thumbFileId: null,
    accounts: input.splits.flatMap((s) => accounts.find((a) => a.id === s.accountId) ?? []).map(({ number, name }) => ({ number, name })),
  };
}

export const sampleTrip: Omit<TripInput, "date"> = {
  from: { label: FROM, lat: null, lon: null },
  to: { label: TO, lat: null, lon: null },
  miles: String(MILES),
  roundTrip: true,
  purpose: "Planning the summer retreat",
};

export const sampleMileage = (today: string): Mileage => ({ today, trips: [], usual: [], rates: [{ id: ID, startsOn: "2000-01-01", endsOn: null, rate: RATE }], places: { home: null, area: null, church: null } });

/** The places a search in practice finds. */
export const samplePlaces: FoundPlace[] = [TO, "Maple Street Hospital", "Hillside Park"].map((name) => ({ label: name, name, address: "", precision: "address", lat: 0, lon: 0, away: null, far: false }));

export function sampleHandIn(day: string): HandInScreen {
  const accounts = accountsFor(day);
  return {
    receipts: [{ id: `${ID}-receipt`, vendor: VENDOR, date: day, cents: TOTAL, paidBy: "own", accounts: [{ number: accounts[0]!.number, name: accounts[0]!.name, amountCents: TOTAL }], purpose: "", problem: null, note: null }],
    trips: [{ id: `${ID}-trip`, date: day, from: FROM, to: TO, purpose: sampleTrip.purpose, totalMiles: MILES * 200, roundTrip: true, rate: RATE, problem: null, note: null }],
    waiting: [],
    years: [accounts[0]!.year],
    accounts,
  };
}

/** The photo: drawn here, so nothing is fetched. */
export function samplePicture(day: string): string {
  const [y, m, d] = day.split("-");
  const row = (at: number, left: string, right: string, bold = false) =>
    `<g font-weight="${bold ? 700 : 400}"><text x="60" y="${at}">${left}</text><text x="350" y="${at}" text-anchor="end">${right}</text></g>`;
  const middle = (at: number, text: string, size = 17, bold = false) => `<text x="205" y="${at}" text-anchor="middle" font-size="${size}" font-weight="${bold ? 700 : 400}">${text}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="410" height="440" viewBox="0 0 410 440"><rect width="410" height="440" fill="#B9A992"/><rect x="34" y="14" width="342" height="412" fill="#FFFDF8"/><g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="17" fill="#24221F">${middle(60, "MAPLE DINER", 22, true)}${middle(90, "PRACTICE RECEIPT")}${middle(116, `${m}/${d}/${y}`)}${row(172, "2 Soup", "14.00")}${row(200, "2 Sandwich", "24.00")}${row(228, "Tax", "3.88")}<path d="M60 246H350" stroke="#24221F" stroke-dasharray="6 5"/>${row(276, "TOTAL", "$41.88", true)}${middle(340, "Thank you!")}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
