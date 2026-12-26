/** The ids, times and dates every part of the move's mapping reads the same way. */

import { createHash } from "node:crypto";
import { isDate } from "../mileage";

/** Every id the move makes starts with this, so what it made can be told apart. */
export const MOVE_ID_PREFIX = "6d6f7665-";

/** The same id for the same old record every time, so a second run changes nothing. */
export function moveId(kind: string, oldId: string): string {
  const h = createHash("sha256").update(`receipt-move:${kind}:${oldId}`).digest("hex");
  return `${MOVE_ID_PREFIX}${h.slice(0, 4)}-8${h.slice(4, 7)}-${"89ab"[parseInt(h[7]!, 16) % 4]}${h.slice(8, 11)}-${h.slice(11, 23)}`;
}

export const time = (value: string | null): Date | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100 ? null : d;
};

export const day = (value: string | null) => (value && isDate(value) && value >= "2000-01-01" && value <= "2100-12-31" ? value : null);
export const INT_MAX = 2_147_483_647;
