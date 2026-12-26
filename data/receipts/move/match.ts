/** Who is who (story 21.6): each old account beside a portal person, matched by email. Client code. */
import type { OldPerson } from "./wire";

export type PortalChoice = { id: string; name: string; email: string; active: boolean };

/** Old account id -> portal person id, or "" to leave out for now. An account with nothing in it is left out. */
export function matchPeople(old: OldPerson[], portal: PortalChoice[]): Record<string, string> {
  const byEmail = new Map(portal.map((p) => [p.email.trim().toLowerCase(), p.id]));
  return Object.fromEntries(old.map((o) => [o.id, hasRecords(o) && o.email ? (byEmail.get(o.email.trim().toLowerCase()) ?? "") : ""]));
}

export const hasRecords = (p: OldPerson) => p.receipts.length + p.trips.length + p.usualTrips.length > 0;
