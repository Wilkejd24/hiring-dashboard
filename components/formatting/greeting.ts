import { CHURCH_TIME_ZONE } from "./format";
import { firstNameOf } from "@/data/core/first-name";

/** E10-REQ-0301: "Good morning, <first name>" by the hour in church time. */
export function greeting(name: string, now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now));
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const first = firstNameOf(name);
  return first ? `Good ${part}, ${first}` : `Good ${part}`;
}

export const longDate = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long", month: "long", day: "numeric" });
