import { actorFromSession, isAccessRefused } from "@/src/access";
import { getMyExport, type OwnSelection } from "@/src/access/receipts-hand-in";
import { staffSessionFrom } from "@/src/identity/session";
import { exportResponse, notFound } from "../export-response";

/** One's own PDF or spreadsheet, for one's records. It hands nothing in (story 21.4). */

const ids = (value: string | null) => (value ? value.split(",").slice(0, 500) : []);

export async function GET(request: Request) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const query = new URL(request.url).searchParams;
  const handInId = query.get("handIn");
  const all = query.get("all");
  const selection: OwnSelection = handInId ? { handInId } : all === "1" || all === "receipts" ? { all: all === "1" ? true : all } : { receiptIds: ids(query.get("receipts")), tripIds: ids(query.get("trips")) };
  try {
    const data = await getMyExport(actorFromSession(session), selection);
    return data ? await exportResponse(data, query) : notFound();
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
