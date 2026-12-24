/** How a receipt's date reads in lists: "January 8", with the year when it is not this one. */
export function dayWords(date: string | null, today = new Date()): string {
  if (!date) return "No date";
  const value = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: value.getUTCFullYear() === today.getFullYear() ? undefined : "numeric", timeZone: "UTC" }).format(value);
}
