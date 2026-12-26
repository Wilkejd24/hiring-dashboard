import { strToU8, zipSync } from "fflate";
import { churchDate } from "../core/church-date";
import { handInTotals, type HandInReceipt, type HandInTrip } from "./hand-in-model";
import { shortPlace } from "./trip-model";

/**
 * The spreadsheet of receipts and trips (story 21.4), as CSV or XLSX. One row an account share and one a trip, then the
 * totals. Mileage is rounded once for each hand-in, as it is paid. Nothing typed by a person can become a formula.
 */

export type SheetGroup = {
  person: string;
  state: string;
  handedInAt: Date | null;
  receipts: HandInReceipt[];
  trips: HandInTrip[];
};

/** A number cell, written with this many decimals. */
export type Cell = string | { n: number; dp: number };

const money = (cents: number): Cell => ({ n: cents / 100, dp: 2 });

export const COLUMNS = ["Person", "Type", "Date", "Vendor or trip", "Account #", "Account", "Paid with", "Miles", "Rate ($/mile)", "Amount", "Purpose", "State", "Handed in"];

export function sheetRows(groups: SheetGroup[]): Cell[][] {
  const rows: Cell[][] = [];
  const totals = { card: 0, own: 0, mileage: 0 };
  for (const g of groups) {
    const handed = g.handedInAt ? churchDate(g.handedInAt) : "";
    for (const r of g.receipts) {
      const shares = r.accounts.length ? r.accounts : [{ number: "", name: "", amountCents: r.cents }];
      for (const a of shares) {
        rows.push([g.person, "Receipt", r.date ?? "", r.vendor, a.number, a.name, r.paidBy === "own" ? "Own money" : "Church card", "", "", (shares.length > 1 ? a.amountCents : r.cents) === null ? "" : money((shares.length > 1 ? a.amountCents : r.cents)!), r.purpose, g.state, handed]);
      }
    }
    for (const t of g.trips) {
      const route = [t.from, t.to].filter(Boolean).map(shortPlace).join(" to ");
      rows.push([
        g.person, "Trip", t.date, [route, t.roundTrip ? "(round trip)" : ""].filter(Boolean).join(" "), "", "", "Own money", { n: t.totalMiles / 100, dp: 2 },
        t.rate === null ? "" : { n: t.rate / 10000, dp: 4 },
        // Exact, so that the column adds up to what is rounded once below.
        t.rate === null ? "" : { n: (t.totalMiles * t.rate) / 1e6, dp: 4 },
        t.purpose, g.state, handed,
      ]);
    }
    const sum = handInTotals(g.receipts, g.trips);
    totals.card += sum.cardCents;
    totals.own += sum.ownCents;
    totals.mileage += sum.mileageCents;
  }
  const line = (label: string, cents: number): Cell[] => ["", "", "", label, "", "", "", "", "", money(cents), "", "", ""];
  return [...rows, line("Church card", totals.card), line("Pay me back", totals.own), line("Mileage (rounded once)", totals.mileage), line("Total", totals.card + totals.own + totals.mileage)];
}

/** A value a spreadsheet would read as a formula is kept as text. */
const guarded = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

const csvCell = (c: Cell) => {
  const s = typeof c === "string" ? guarded(c) : c.n.toFixed(c.dp);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// The mark at the start makes Excel read it as UTF-8.
export const csvOf = (rows: Cell[][]) => `\uFEFF${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;

export const toCsv = (groups: SheetGroup[]) => csvOf([COLUMNS, ...sheetRows(groups)]);

const xml = (s: string) =>
  s
    // Characters XML cannot hold.
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The smallest workbook that opens: one sheet, text written in the cell (never a formula), two number formats. */
export function workbook(name: string, columnWidths: number[], rows: Cell[][]): Uint8Array {
  const sheet = rows
    .map((row, i) => {
      const cells = row.map((c) => {
        if (typeof c !== "string") return `<c s="${c.dp === 4 ? 2 : 1}"><v>${c.n}</v></c>`;
        return c === "" ? "<c/>" : `<c t="inlineStr"${i === 0 ? ' s="3"' : ""}><is><t xml:space="preserve">${xml(guarded(c))}</t></is></c>`;
      });
      return `<row>${cells.join("")}</row>`;
    })
    .join("");
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const widths = columnWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet xmlns="${main}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0000"/></numFmts><fonts count="2"><font/><font><b/></font></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${sheet}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, body]) => [name, strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`)])));
}

export const toXlsx = (groups: SheetGroup[]) => workbook("Receipts and mileage", [20, 9, 12, 32, 10, 28, 12, 9, 13, 12, 30, 12, 12], [COLUMNS, ...sheetRows(groups)]);
