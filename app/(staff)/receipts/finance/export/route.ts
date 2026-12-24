import { actorFromSession, isAccessRefused } from "@/src/access";
import { getFinanceExport } from "@/src/access/receipts-hand-in";
import { staffSessionFrom } from "@/src/identity/session";
import { exportResponse, notFound } from "../../export-response";

/** Finance's PDF of one hand-in, or spreadsheet of one or of all that are waiting or finished (story 21.4). */

export async function GET(request: Request) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const query = new URL(request.url).searchParams;
  const handInId = query.get("handIn");
  try {
    const data = await getFinanceExport(actorFromSession(session), handInId ? { handInId } : { state: query.get("state") === "finished" ? "finished" : "open", person: query.get("person") ?? undefined, year: query.get("year") ?? undefined });
    return data ? await exportResponse(data, query) : notFound();
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
