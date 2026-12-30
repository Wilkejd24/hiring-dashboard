import { actorFromSession } from "@/data/access";
import { listPossessions, type PossessionLine } from "@/data/access/possessions";
import { errorFields } from "@/data/core/log";
import type { StaffSession } from "@/data/identity/session";
import { possessionSummary } from "@/data/offboarding/possession-kinds";
import { Fold } from "./fold";
import { HasList } from "./has-list";

/** "What Robin has". A read that fails says so here and takes nothing else on the page with it. */
export async function HasCard({ staff, personId, firstName, portalAccess }: { staff: StaffSession; personId: string; firstName: string; portalAccess: boolean }) {
  let has: PossessionLine[];
  try {
    has = await listPossessions(actorFromSession(staff), personId);
  } catch (error) {
    console.error("possessions failed", errorFields(error));
    return <p className="text-base">Couldn’t load what {firstName} has. Reload the page.</p>;
  }
  return (
    <Fold title={`What ${firstName} has`} line={possessionSummary(has)}>
      <HasList personId={personId} lines={has} portalAccess={portalAccess} />
    </Fold>
  );
}
