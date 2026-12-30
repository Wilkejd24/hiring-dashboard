/** Story 26.10: what an onboarding step can say it gives. No database imports: browsers load this. */

import { POSSESSION_LABELS, possessionKinds, type PossessionKind } from "@/data/offboarding/possession-kinds";

/** Not a thing anyone writes down: the line ticks itself when the new hire's portal account is named. */
export const PORTAL = "portal";

export const gives = [...possessionKinds, PORTAL] as const;
export type Gives = PossessionKind | typeof PORTAL;

export const GIVES_LABELS: Record<Gives, string> = { ...POSSESSION_LABELS, [PORTAL]: "Staff portal" };

/** The order of "What we gave": the things, with the portal after the church email. */
export function givesRank(kind: Gives): number {
  return kind === PORTAL ? possessionKinds.indexOf("email") + 0.5 : possessionKinds.indexOf(kind);
}
