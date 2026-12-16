"use client";

import { useSyncExternalStore } from "react";

const CHURCH_ZONE = "America/Chicago";
const DAY: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" };
const CLOCK: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

/** The interview in the browser's own zone, or null when that gives the same local time as church time. */
function localText(startsAt: string): string | null {
  const at = new Date(startsAt);
  const wall = (zone?: string) => `${new Intl.DateTimeFormat("en-US", { ...DAY, timeZone: zone }).format(at)} ${new Intl.DateTimeFormat("en-US", { ...CLOCK, timeZone: zone }).format(at)}`;
  if (wall() === wall(CHURCH_ZONE)) return null;
  return `${new Intl.DateTimeFormat("en-US", DAY).format(at)} at ${new Intl.DateTimeFormat("en-US", { ...CLOCK, timeZoneName: "short" }).format(at)}`;
}

const noSubscription = () => () => {};

/**
 * E14-REQ-33: when the browser's own time zone gives a different local time than church time, says it
 * too ("Your time: Tuesday, March 9 at 3:00 PM EST"). Nothing shows when the zones agree, and nothing
 * on the server (it cannot know the zone), so the server's markup and the first render match.
 */
export function InterviewLocalTime({ startsAt }: { startsAt: string }) {
  const text = useSyncExternalStore(noSubscription, () => localText(startsAt), () => null);
  if (!text) return null;
  return (
    <p className="m-0 tabular-nums text-text-muted" data-testid="applicant-interview-local">
      Your time: {text}
    </p>
  );
}
