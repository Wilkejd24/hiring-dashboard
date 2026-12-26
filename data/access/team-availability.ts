import { and, eq, inArray } from "drizzle-orm";
import { calendarConnection, staffCalendarConnection } from "@/data/hiring/schema";
import { staffByIdsTx } from "@/data/hiring/interview-staff";
import { getDb, type Tx } from "@/data/platform/db";
import { freeBusy, ownFreeBusy, teamFreeBusy } from "@/data/platform/google-calendar/free-busy";
import { googleErrorKind, GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { type BusyBlock } from "@/data/platform/google-calendar/transport";

/**
 * Epic 15, story 15.1 (E15-REQ-01..03): who is busy. Busy/free only, never event
 * details. A calendar that can't be read is `null` and is never treated as free.
 */

type Db = ReturnType<typeof getDb> | Tx;
export type Person = { id: string; name: string; email: string };
export type ReadBy = "church" | "own";
export type StaffBusy = { busy: BusyBlock[] | null; by: ReadBy | null };

/** Each person's busy blocks: their own connection when they made one, else the church connection. Never throws for Google. */
export async function readStaffBusy(db: Db, people: readonly Person[], from: Date, to: Date): Promise<Map<string, StaffBusy>> {
  const result = new Map<string, StaffBusy>();
  if (people.length === 0) return result;
  const own = await db
    .select({ userId: staffCalendarConnection.userId })
    .from(staffCalendarConnection)
    .where(and(inArray(staffCalendarConnection.userId, people.map((p) => p.id)), eq(staffCalendarConnection.status, "connected")));
  const connected = new Set(own.map((r) => r.userId));
  const rest: Person[] = [];
  for (const person of people) {
    if (!connected.has(person.id)) {
      rest.push(person);
      continue;
    }
    try {
      result.set(person.id, { busy: await ownFreeBusy(person.id, from, to), by: "own" });
    } catch (error) {
      if (!(error instanceof GoogleCalendarError)) throw error;
      const kind = googleErrorKind(error);
      console.error("interview.own_free_busy_failed", { kind });
      rest.push(person);
    }
  }
  let shared = new Map<string, BusyBlock[] | null>();
  try {
    shared = await teamFreeBusy(from, to, rest.map((p) => p.email));
  } catch (error) {
    if (!(error instanceof GoogleCalendarError)) throw error;
    const kind = googleErrorKind(error);
    console.error("interview.team_free_busy_failed", { kind });
  }
  for (const person of rest) {
    const busy = shared.get(person.email) ?? null;
    result.set(person.id, { busy, by: busy ? "church" : null });
  }
  return result;
}

export type TeamBusy = {
  /** The calendar owner's blocks. */
  owner: BusyBlock[];
  /** The other interviewers' blocks together. */
  others: BusyBlock[];
  /** Names of interviewers busy somewhere in the range. */
  busyNames: string[];
  /** Names of interviewers whose calendar couldn't be read. */
  unreadable: string[];
};

/**
 * The calendar owner's and the other interviewers' busy blocks between two
 * moments. A failure on the owner's calendar throws `GoogleCalendarError`, as
 * `freeBusy` does; a colleague's failure lands in `unreadable`.
 */
export async function teamBusy(db: Db, interviewerIds: readonly string[], from: Date, to: Date): Promise<TeamBusy> {
  const owner = await freeBusy(from, to);
  const [connection] = await db.select({ ownerId: calendarConnection.connectedBy }).from(calendarConnection).limit(1);
  const people = await staffByIdsTx(db as Tx, interviewerIds.filter((id) => id !== connection?.ownerId));
  const read = await readStaffBusy(db, people, from, to);
  const result: TeamBusy = { owner, others: [], busyNames: [], unreadable: [] };
  for (const person of people) {
    const busy = read.get(person.id)?.busy ?? null;
    if (!busy) result.unreadable.push(person.name);
    else if (busy.length > 0) {
      result.busyNames.push(person.name);
      result.others.push(...busy);
    }
  }
  return result;
}

/** "Pat Smith's calendar" / "Pat Smith's and Lee Jones's calendars". */
export function calendarsOf(names: readonly string[]): string {
  const owned = names.map((n) => `${n}'s`);
  const list = owned.length < 2 ? owned.join("") : `${owned.slice(0, -1).join(", ")} and ${owned.at(-1)}`;
  return `${list} calendar${names.length > 1 ? "s" : ""}`;
}
