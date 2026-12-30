// What each step of an offboarding says under its title.

import type { OffboardingPage, TaskView } from "@/data/access/offboarding";
import { formatDay } from "@/components/formatting/format";
import { firstNameOf } from "@/data/core/first-name";
import { dayWords, longDayWords, monthDayWords } from "@/data/hiring/onboarding-model";
import { daysBetween } from "@/data/hiring/start-date";

/** "Late" or "Today" on an open step; nothing otherwise. */
export function chipOf(t: TaskView, today: string): { text: string; late: boolean } | null {
  if (t.state !== "open") return null;
  if (t.due < today) return { text: "Late", late: true };
  return t.due === today ? { text: "Today", late: false } : null;
}

/** The last day is said in full, other days shorter; on a same-day offboarding, today is just "Today". */
function dueWords(due: string, view: OffboardingPage): string {
  const { today, run } = view;
  if (due < today) return `Was due ${dayWords(due, today)}`;
  if (run.sameDay && due === today) return "Today";
  if (daysBetween(today, due) < 2) return `Due ${dayWords(due, today)}`;
  return `Due ${due === run.lastDay ? longDayWords(due, today) : monthDayWords(due, today)}`;
}

function doneLine(t: TaskView, view: OffboardingPage): string {
  if (t.mark === "portal_access") return view.accessOff ? `Off since ${formatDay(view.accessOff.at)} · turned off by ${view.accessOff.by}` : "Access is off";
  if (t.mark === "receipts") return "Everything is handed in";
  if (t.mark === "leftovers") return "Nothing is left";
  const by = t.doneByName ? `Marked done by ${t.doneByName}${t.doneAt ? ` · ${formatDay(t.doneAt)}` : ""}` : "Done";
  // Said on the takeover step; on the email step when Settings no longer has one.
  const says = t.mark === "takeover" || (t.mark === "email" && !view.tasks.some((other) => other.mark === "takeover"));
  return says && view.emailToName ? `${by} · Email goes to ${view.emailToName}` : by;
}

export function lineOf(t: TaskView, view: OffboardingPage, viewerId: string): string {
  if (t.state === "skipped") return "Not needed";
  if (t.state === "done") return doneLine(t, view);
  const due = dueWords(t.due, view);
  const who = firstNameOf(t.assigneeName);
  if (t.mark === "receipts") return `${due} · ${firstNameOf(view.person.name)} hands them in, and this ticks itself`;
  if (t.mark === "leftovers") return `${due} · ${who} · ticks itself`;
  if (t.mark === "portal_access") return `${due} · ${who} · ticks itself when access is off`;
  if (t.who === "leaver") return `${due} · ${firstNameOf(view.person.name)} does it, ${t.assigneeId === viewerId ? "you tick" : `${who} ticks`} it`;
  return `${due} · ${who}`;
}

/** The email step says who gets the new mail, once somebody has been chosen, whatever its own words are by now. */
export function detailsOf(t: TaskView, view: OffboardingPage): string | null {
  if (t.mark !== "email" || !view.emailToName) return t.details;
  if (t.details?.includes("someone else")) return t.details.replace("someone else", view.emailToName);
  return [t.details, `New mail goes to ${view.emailToName}.`].filter(Boolean).join("\n");
}
