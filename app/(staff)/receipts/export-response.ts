import type { ExportData } from "@/src/access/receipts-hand-in";
import { churchDate } from "@/src/core/church-date";
import { buildPacket } from "@/src/receipts/packet";
import { toCsv, toXlsx } from "@/src/receipts/spreadsheet";

/** The PDF or spreadsheet as a download (story 21.4). The name is made up here, and nothing is kept by a cache. */

export const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

export async function exportResponse(data: ExportData, query: URLSearchParams): Promise<Response> {
  const kind = query.get("kind");
  const name = `receipts-${churchDate(new Date())}`;
  const headers = (type: string, disposition: string, ext: string) => ({ ...PRIVATE, "Content-Type": type, "Content-Disposition": `${disposition}; filename="${name}.${ext}"` });
  if (kind === "csv") return new Response(toCsv(data.groups, data.financeInUse), { headers: headers("text/csv; charset=utf-8", "attachment", "csv") });
  if (kind === "xlsx") return new Response(new Uint8Array(toXlsx(data.groups, data.financeInUse)), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "attachment", "xlsx") });
  const [group] = data.groups;
  if (kind !== "pdf" || !group) return notFound();
  const body = await buildPacket({
    personName: group.person,
    receipts: group.receipts,
    trips: group.trips,
    summary: query.get("summary") !== "0",
    order: query.get("sort") === "account" ? "account" : "date",
    financeInUse: data.financeInUse,
  });
  return new Response(body, { headers: headers("application/pdf", "inline", "pdf") });
}
