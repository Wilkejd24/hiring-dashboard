import { MILEAGE } from "@/src/receipts/spending";
import { MAX_SLICES, type SliceColor } from "./colors";

export type WheelLine = { key: string; label: string; cents: number };
export type Slice = WheelLine & { share: number; color: SliceColor };

/** The person's own lines as the wheel counts them: each account line, and mileage. */
export function ownLines(data: { categories: { key: string; number: string | null; name: string; mineCents: number }[]; mileage: { cents: number } | null }, title: (number: string | null, name: string) => string): WheelLine[] {
  return [
    ...data.categories.map((c) => ({ key: c.key, label: title(c.number, c.name), cents: c.mineCents })),
    ...(data.mileage ? [{ key: MILEAGE, label: "Mileage", cents: data.mileage.cents }] : []),
  ];
}

/**
 * The wheel's slices, as the old app made them: only amounts above zero (a wheel can't show refunds), the biggest
 * each in their own colour and, past eight, the rest folded into one "Other".
 */
export function wheelSlices(lines: WheelLine[]): Slice[] {
  const positive = lines.filter((l) => l.cents > 0).sort((a, b) => b.cents - a.cents);
  const sum = positive.reduce((s, l) => s + l.cents, 0);
  const keep = positive.length > MAX_SLICES ? MAX_SLICES - 1 : positive.length;
  const slices: Slice[] = positive.slice(0, keep).map((l, i) => ({ ...l, share: l.cents / sum, color: i }));
  const rest = positive.slice(keep);
  if (rest.length) {
    const cents = rest.reduce((s, l) => s + l.cents, 0);
    slices.push({ key: "~other", label: `Other (${rest.length} lines)`, cents, share: cents / sum, color: "other" });
  }
  return slices;
}

export const percent = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
