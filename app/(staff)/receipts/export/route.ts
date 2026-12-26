import { actorFromSession, isAccessRefused } from "@/data/access";
import { getMyExport, type OwnSelection } from "@/data/access/receipts-hand-in";
import { staffSessionFrom } from "@/data/identity/session";
import { exportResponse, notFound } from "../export-response";

/** One's own PDF or spreadsheet, for one's records. It hands nothing in (story 21.4). */

const ids = (value: string | null) => (value ? value.split(",").slice(0, 500) : []);

export async function GET(request: Request) {
  const session = await staffSessionFrom(request.headers);
  if (!session) return notFound();
  const query = new URL(request.url).searchParams;
  const handInId = query.get("handIn");
  const all = query.get("all");
  const list = query.get("list");
  const selection: OwnSelection = handInId
    ? { handInId }
    : list !== null
      ? { listIds: ids(list) }
      : all === "1" || all === "receipts"
        ? { all: all === "1" ? true : all }
        : { receiptIds: ids(query.get("receipts")), tripIds: ids(query.get("trips")) };
  try {
    const data = await getMyExport(actorFromSession(session), selection);
    if (!data) return notFound();
    // A list holds receipts in several states; its PDF prints them as one (story 21.12).
    const [first] = data.groups;
    const oneList = list !== null && first && query.get("kind") === "pdf";
    return await exportResponse(oneList ? { ...data, groups: [{ ...first, receipts: data.groups.flatMap((g) => g.receipts) }] } : data, query);
  } catch (error) {
    if (isAccessRefused(error)) return notFound();
    throw error;
  }
}
