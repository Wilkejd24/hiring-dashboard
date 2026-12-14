/** Dates are stored in UTC and shown in the church's time zone (spine: Dates). */
export const CHURCH_TIME_ZONE = "America/Chicago";

const dateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: CHURCH_TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "medium",
});

export function formatDateTime(value: Date): string {
  return dateTime.format(value);
}
