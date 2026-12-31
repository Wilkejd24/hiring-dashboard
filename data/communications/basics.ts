import type { Need } from "./kinds";
import type { RequestWhen } from "./question";

/** Story 22.16: which of the basics a request is asked, the one rule for the form and the server. Pure. */

const FOR_SOMEONE: readonly Need[] = ["design", "tell", "signup", "video", "event"];

/** `dated`: it started from an event, or has a date already, so the date stays on the form. */
export function basicsFor(needs: readonly Need[], when: RequestWhen, dated: boolean) {
  const asksWhen = needs.includes("tell") || needs.includes("signup");
  const event = needs.includes("event");
  return {
    audience: needs.some((n) => FOR_SOMEONE.includes(n)),
    when: asksWhen && !event,
    /** The date, the time and the place. */
    date: event || (asksWhen ? when === "date" : dated),
    /** A date must be given. An event's own, filled in where nothing asks when, may be taken out. */
    dateNeeded: event || (asksWhen && when === "date"),
  };
}
