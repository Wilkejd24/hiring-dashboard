import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { churchDate } from "../core/church-date";
import { many } from "./hand-in-model";
import { formatMiles, formatRate, summarizeTrips } from "./mileage";
import { formatCents } from "./money";
import { day, FILL, fit, FOOT, INK, MARGIN, MUTED, PAGE_H, PAGE_W, RIGHT, RULE, safeText, sameDay, WIDTH } from "./pdf-style";
import { csvOf, workbook, type Cell } from "./spreadsheet";
import { shortPlace, type TripEnd } from "./trip-model";

/**
 * The mileage report (story 21.11), as the old app's: every trip of a period with its miles and rate, the miles at each
 * rate, the total miles and the total, rounded once. A trip with no rate says so and is not counted.
 */

export type ReportTrip = { date: string; purpose: string; from: TripEnd | null; to: TripEnd | null; roundTrip: boolean; miles: number; totalMiles: number; rate: number | null };
export type MileageReport = { personName: string; period: string; trips: ReportTrip[]; generatedAt?: Date };

const RED = rgb(0.66, 0.2, 0.14);
const summary = (trips: ReportTrip[]) => summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })));

/** Miles at each rate, the highest first and "no rate" last. */
function milesByRate(trips: ReportTrip[]) {
  const by = new Map<number | null, number>();
  for (const t of trips) by.set(t.rate, (by.get(t.rate) ?? 0) + t.totalMiles);
  return [...by].map(([rate, miles]) => ({ rate, miles })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
}

export const MILEAGE_COLUMNS = ["Date", "Description", "From", "To", "Round trip", "Miles entered (one way)", "Miles claimed", "Rate ($/mile)", "Amount"];

export function mileageRows({ personName, period, trips }: MileageReport): Cell[][] {
  const sum = summary(trips);
  return [
    ...trips.map((t): Cell[] => [
      t.date, t.purpose, t.from?.label ?? "", t.to?.label ?? "", t.roundTrip ? "Yes" : "No", { n: t.miles / 100, dp: 2 }, { n: t.totalMiles / 100, dp: 2 },
      t.rate === null ? "no rate" : { n: t.rate / 10000, dp: 4 },
      // Exact, so that the column adds up to what is rounded once below.
      t.rate === null ? "" : { n: (t.totalMiles * t.rate) / 1e6, dp: 4 },
    ]),
    ["", "TOTAL (rounded once)", "", "", "", "", { n: sum.totalMilesX100 / 100, dp: 2 }, "", { n: sum.cents / 100, dp: 2 }],
    ["", `${personName} ${period}`.trim(), "", "", "", "", "", "", ""],
  ];
}

export const mileageCsv = (report: MileageReport) => csvOf([MILEAGE_COLUMNS, ...mileageRows(report)]);
export const mileageXlsx = (report: MileageReport) => workbook("Mileage", [12, 36, 22, 22, 11, 16, 14, 13, 12], [MILEAGE_COLUMNS, ...mileageRows(report)]);

/** At most two lines; the second is cut short when there is more. */
function twoLines(text: string, font: PDFFont, size: number, max: number): string[] {
  const words = text.split(" ");
  let first = words.shift() ?? "";
  while (words.length && font.widthOfTextAtSize(`${first} ${words[0]}`, size) <= max) first += ` ${words.shift()}`;
  return [fit(first, font, size, max), ...(words.length ? [fit(words.join(" "), font, size, max)] : [])];
}

export async function mileagePdf({ personName, period, trips, generatedAt = new Date() }: MileageReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Mileage reimbursement report");
  doc.setCreator("Staff portal");
  doc.setProducer("Staff portal");
  sameDay(doc, generatedAt);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = safeText(regular);
  const prepared = day(churchDate(generatedAt));
  const sum = summary(trips);

  let page!: PDFPage;
  let y = 0;
  const text = (s: string, x: number, size = 10, font = regular, color = INK) => page.drawText(safe(s), { x, y, size, font, color });
  const right = (s: string, x: number, size = 10, font = regular, color = INK) => text(s, x - font.widthOfTextAtSize(safe(s), size), size, font, color);
  const rule = (at: number, thickness = 0.4, color = RULE) => page.drawLine({ start: { x: MARGIN, y: at }, end: { x: RIGHT, y: at }, thickness, color });
  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN - 10;
    text("MILEAGE REPORT", MARGIN, 8, bold, MUTED);
    rule(y - 6);
    y -= 34;
  };
  const room = (need: number) => {
    if (y - need >= FOOT) return false;
    newPage();
    return true;
  };

  newPage();
  text("Mileage Reimbursement Report", MARGIN, 22, bold);
  y -= 18;
  page.drawRectangle({ x: MARGIN, y: y - 44, width: WIDTH, height: 44, color: FILL });
  const top = y;
  let x = MARGIN + 10;
  for (const [label, value, share] of [["Name", personName || "-", 0.36], ["Period", period, 0.4], ["Prepared", prepared, 0.24]] as const) {
    const width = share * (WIDTH - 20);
    y = top - 15;
    text(label.toUpperCase(), x, 7, bold, MUTED);
    y = top - 31;
    text(fit(safe(value), regular, 11, width - 8), x, 11);
    x += width;
  }
  y = top - 66;

  const at = { date: MARGIN + 6, trip: MARGIN + 70, miles: RIGHT - 70, rate: RIGHT - 6 };
  const head = () => {
    page.drawRectangle({ x: MARGIN, y: y - 6, width: WIDTH, height: 18, color: FILL });
    text("DATE", at.date, 7, bold, MUTED);
    text("TRIP", at.trip, 7, bold, MUTED);
    right("MILES", at.miles, 7, bold, MUTED);
    right("RATE", at.rate, 7, bold, MUTED);
    y -= 22;
  };
  head();
  for (const t of trips) {
    const route = [t.from, t.to].flatMap((e) => (e ? [shortPlace(e.label)] : [])).join(" to ");
    const lines = twoLines(safe([t.purpose, route, t.roundTrip ? "(round trip)" : ""].filter(Boolean).join(" - ") || "Trip"), regular, 9, at.miles - at.trip - 60);
    if (room(lines.length * 11 + 8)) head();
    text(day(t.date), at.date, 9);
    right(formatMiles(t.totalMiles), at.miles, 9);
    if (t.rate === null) right("no rate", at.rate, 9, bold, RED);
    else right(`$${formatRate(t.rate)}`, at.rate, 9);
    lines.forEach((line, i) => {
      if (i) y -= 11;
      text(line, at.trip, 9);
    });
    rule(y - 6);
    y -= 17;
  }

  room(130);
  y -= 10;
  text("TOTALS", MARGIN, 7.5, bold, MUTED);
  y -= 18;
  for (const g of milesByRate(trips)) {
    room(16);
    text(g.rate === null ? "Miles with no rate set (not included in total)" : `Miles at $${formatRate(g.rate)} per mile`, at.date, 10, regular, g.rate === null ? RED : INK);
    right(formatMiles(g.miles), at.rate, 10);
    y -= 15;
  }
  room(70);
  y -= 4;
  text(`Total miles (${many(sum.trips, "trip")})`, at.date, 11, bold);
  right(formatMiles(sum.totalMilesX100), at.rate, 11, bold);
  y -= 14;
  rule(y, 1.25, INK);
  y -= 20;
  text("Total reimbursement", at.date, 14, bold);
  right(formatCents(sum.cents), at.rate, 14, bold);
  y -= 15;
  text("Miles x rate for every trip, added exactly, then rounded to the cent once.", at.date, 8, regular, MUTED);

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    y = MARGIN - 6;
    text(`${personName}  |  prepared ${prepared}`, MARGIN, 8, regular, MUTED);
    right(`Page ${i + 1} of ${pages.length}`, RIGHT, 8, regular, MUTED);
  });
  return doc.save();
}
