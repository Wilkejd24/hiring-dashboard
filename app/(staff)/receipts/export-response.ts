import type { ExportData } from "@/data/access/receipts-hand-in";
import { churchDate } from "@/data/core/church-date";
import { buildPacket } from "@/data/receipts/packet";
import { toCsv, toXlsx } from "@/data/receipts/spreadsheet";

/** The PDF or spreadsheet as a download (story 21.4). The name is made up here, and nothing is kept by a cache. */

export const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

const TYPES = { csv: "text/csv; charset=utf-8", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" };

/** A spreadsheet is saved; a PDF opens. */
export const fileHeaders = (name: string, ext: keyof typeof TYPES) => ({ ...PRIVATE, "Content-Type": TYPES[ext], "Content-Disposition": `${ext === "pdf" ? "inline" : "attachment"}; filename="${name}.${ext}"` });

export async function exportResponse(data: ExportData, query: URLSearchParams): Promise<Response> {
  const kind = query.get("kind");
  const name = `receipts-${churchDate(new Date())}`;
  if (kind === "csv") return new Response(toCsv(data.groups), { headers: fileHeaders(name, "csv") });
  if (kind === "xlsx") return new Response(new Uint8Array(toXlsx(data.groups)), { headers: fileHeaders(name, "xlsx") });
  const [group] = data.groups;
  if (kind !== "pdf" || !group) return notFound();
  const body = await buildPacket({
    personName: group.person,
    receipts: group.receipts,
    trips: group.trips,
    summary: query.get("summary") !== "0",
    order: query.get("sort") === "account" ? "account" : "date",
    asBefore: data.asBefore,
  });
  return new Response(body, { headers: fileHeaders(name, "pdf") });
}
