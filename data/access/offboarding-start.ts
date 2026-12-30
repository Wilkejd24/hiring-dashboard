// Story 26.4: what the "Someone is leaving" dialog offers. Portal admins only, like starting.

import { asc, eq, inArray } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { churchDate } from "@/data/core/church-date";
import type { PossessionKind } from "@/data/offboarding/possession-kinds";
import { possession } from "@/data/offboarding/schema";
import { withAccess, type Actor } from "./index";

export type StartChoices = {
  me: string;
  myName: string;
  today: string;
  /** Every staff member but the one asking, those whose access is already off included. */
  staff: { id: string; name: string; active: boolean; /** Something about them is on record. */ onRecord: boolean; /** What the record says they never had. */ not: PossessionKind[] }[];
};

export async function getStartChoices(actor: Actor | null, now: Date = new Date()): Promise<StartChoices> {
  const found = await withAccess<StartChoices>(actor, { permission: "user.manage", action: "offboarding.start_viewed", record: { type: "offboarding" } }, async (tx, a) => {
    const users = await tx.select({ id: user.id, name: user.name, active: user.active }).from(user).orderBy(asc(user.name), asc(user.id));
    const staff = users.filter((u) => u.id !== a.userId);
    const lines = staff.length ? await tx.select({ personId: possession.personId, kind: possession.kind, has: possession.has }).from(possession).where(inArray(possession.personId, staff.map((u) => u.id))) : [];
    return {
      me: a.userId,
      myName: users.find((u) => u.id === a.userId)?.name ?? "",
      today: churchDate(now),
      staff: staff.map((u) => {
        const theirs = lines.filter((l) => l.personId === u.id);
        return { ...u, onRecord: theirs.length > 0, not: theirs.filter((l) => !l.has && l.kind !== "other").map((l) => l.kind as PossessionKind) };
      }),
    };
  });
  return found!;
}
