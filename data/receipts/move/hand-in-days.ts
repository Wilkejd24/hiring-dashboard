/** Which moved receipts make up each hand-in still waiting for finance. */

import { churchDate } from "../../core/church-date";
import type { MovedReceipt } from "./map-receipt";

/** One hand-in for each church day something still waiting was submitted. */
export function handInDays(rows: Pick<MovedReceipt, "oldId" | "state" | "handedInAt">[]): { day: string; handedInAt: Date; oldIds: string[] }[] {
  const days = new Map<string, { day: string; handedInAt: Date; oldIds: string[] }>();
  for (const r of rows) {
    if (r.state !== "handed_in" || !r.handedInAt) continue;
    const key = churchDate(r.handedInAt);
    const found = days.get(key);
    if (!found) days.set(key, { day: key, handedInAt: r.handedInAt, oldIds: [r.oldId] });
    else {
      found.oldIds.push(r.oldId);
      if (r.handedInAt < found.handedInAt) found.handedInAt = r.handedInAt;
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
