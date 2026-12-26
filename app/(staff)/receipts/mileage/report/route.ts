import { actorFromSession, isAccessRefused } from "@/data/access";
import { getMileageReport } from "@/data/access/receipts-report";
import { churchDate } from "@/data/core/church-date";
import { staffSessionFrom } from "@/data/identity/session";
import { mileageCsv, mileagePdf, mileageXlsx } from "@/data/receipts/mileage-report";
import { fileHeaders, notFound } from "../../export-response";

/** One's own mileage report of a period or of one hand-in, as a PDF or spreadsheet (story 21.11). Marks nothing. */

export async function GET(request: Request) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const query = new URL(request.url).searchParams;
  const handInId = query.get("handIn");
  try {
    const report = await getMileageReport(actorFromSession(session), handInId ? { handInId } : { from: query.get("from") ?? "", to: query.get("to") ?? "", made: query.get("made") });
    if (!report) return notFound();
    const name = `mileage-report-${churchDate(new Date())}`;
    const kind = query.get("kind");
    if (kind === "csv") return new Response(mileageCsv(report), { headers: fileHeaders(name, "csv") });
    if (kind === "xlsx") return new Response(new Uint8Array(mileageXlsx(report)), { headers: fileHeaders(name, "xlsx") });
    return kind === "pdf" ? new Response(new Uint8Array(await mileagePdf(report)), { headers: fileHeaders(name, "pdf") }) : notFound();
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
