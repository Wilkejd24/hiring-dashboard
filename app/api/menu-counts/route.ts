import { readMenuCounts } from "@/components/menu/menu-counters";
import { getStaffSession } from "@/data/identity/session";

export const dynamic = "force-dynamic";

/**
 * Story 19.8: the signed-in person's menu numbers. Numbers only, never a name or an id. `have=today` leaves Today's
 * out, for a page that has just worked it out itself (story 19.12).
 */
export async function GET(request?: Request) {
  const staff = await getStaffSession();
  const headers = { "cache-control": "no-store" };
  if (!staff) return Response.json({}, { status: 401, headers });
  const have = request && new URL(request.url).searchParams.get("have") === "today" ? (["today"] as const) : [];
  return Response.json(await readMenuCounts(staff, have), { headers });
}
