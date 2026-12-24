import { readMenuCounts } from "@/app/(staff)/menu-counters";
import { getStaffSession } from "@/src/identity/session";

export const dynamic = "force-dynamic";

/** Story 19.8: the signed-in person's menu numbers. Numbers only, never a name or an id. */
export async function GET() {
  const staff = await getStaffSession();
  const headers = { "cache-control": "no-store" };
  if (!staff) return Response.json({}, { status: 401, headers });
  return Response.json(await readMenuCounts(staff), { headers });
}
