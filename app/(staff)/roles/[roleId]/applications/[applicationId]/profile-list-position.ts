// Where this candidate sits in the list the user came from, and the profile's own links that keep that list.

import type { ApplicationProfile } from "@/data/access/candidates";
import { listFor } from "../../list-order";
import type { ProfileTab } from "./profile-tabs";
import type { ProfileData } from "./profile-reads";

export function listPosition({
  app,
  rolePage,
  listParams,
  tab,
}: {
  app: ApplicationProfile;
  rolePage: ProfileData["rolePage"];
  listParams: { chip: string | undefined; sort: string | undefined; dir: string | undefined };
  tab: ProfileTab;
}) {
  let pager: { position: number; total: number; ids: { previous: string | null; next: string | null }; carried: typeof listParams } | null = null;
  if (rolePage) {
    const endedRole = rolePage.role.status === "filled" || rolePage.role.status === "closed";
    for (const carried of [listParams, {}] as (typeof listParams)[]) {
      const list = listFor(rolePage, endedRole, carried);
      const rows = list.rows;
      const at = rows.findIndex((r) => r.id === app.id);
      if (at >= 0) {
        // Carry what the list resolved to (an unknown choice or sort in the address falls back to the defaults).
        const resolved = {
          chip: list.chip.key !== list.defaultChip ? list.chip.key : undefined,
          sort: list.sort !== "stage" ? list.sort : undefined,
          dir: list.desc ? "desc" : undefined,
        };
        pager = { position: at + 1, total: rows.length, ids: { previous: rows[at - 1]?.id ?? null, next: rows[at + 1]?.id ?? null }, carried: resolved };
        break;
      }
    }
  }
  // A link inside the profile that stays on this candidate keeps the list the user came from (chip, sort, dir).
  const tabHref = (target: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(listParams)) if (v) q.set(k, v);
    q.set("tab", target);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return `?${q.toString()}`;
  };
  const pagerHref = (id: string | null) => {
    if (!id || !pager) return null;
    const q = new URLSearchParams();
    if (pager.carried.chip) q.set("chip", pager.carried.chip);
    if (pager.carried.sort) q.set("sort", pager.carried.sort);
    if (pager.carried.dir) q.set("dir", pager.carried.dir);
    // The neighbour opens on the tab shown here.
    if (tab !== "overview") q.set("tab", tab);
    const qs = q.toString();
    return `/roles/${app.role.id}/applications/${id}${qs ? `?${qs}` : ""}`;
  };

  return { pager, tabHref, pagerHref };
}
