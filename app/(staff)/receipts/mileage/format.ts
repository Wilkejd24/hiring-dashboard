import { formatMiles } from "@/data/receipts/mileage";

/** How the mileage pages write dates and distances. Dates are church days (YYYY-MM-DD), so they are read as UTC. */

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
  return (day: string) => f.format(new Date(`${day}T00:00:00Z`));
};

export const dayName = format({ month: "long", day: "numeric" });
export const monthName = format({ month: "long" });

export const miles = (x100: number) => `${formatMiles(x100)} ${x100 === 100 ? "mile" : "miles"}`;
export const tripCount = (n: number) => `${n} ${n === 1 ? "trip" : "trips"}`;
export const unratedNote = (n: number) => `${tripCount(n)} with no rate ${n === 1 ? "isn’t" : "aren’t"} counted.`;
