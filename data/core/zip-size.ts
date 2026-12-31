import { Inflate } from "fflate";

/**
 * Checks the unpacked size of a ZIP (a Word file) before anything else reads it. Measured a piece at a time: nothing
 * is kept unless it is asked for, and then only what was measured. Pure, safe in client components.
 */

/** The most a Word file may grow by when unpacked, to be read or shown. */
export const MAX_DOCX_GROWTH_BYTES = 8_000_000;

const END = 0x06054b50;
const LISTED = 0x02014b50;
const LOCAL = 0x04034b50;
/** Packed bytes unpacked per step. */
const STEP = 2048;

/** False once the parts together unpack to over `max` bytes more than their packed size. Throws on a file it can't read. */
export function zipGrowthWithin(bytes: Uint8Array, max: number): boolean {
  return measure(bytes, max);
}

/**
 * The entries by name, unpacked, or null when they are too large together. For showing a file: the viewer is given
 * exactly what was measured, never the stranger's ZIP, which another reader could read differently. Also bounded in
 * total, so many entries over the same packed bytes cannot add up. Throws on a file it can't read.
 */
export function unzipWithin(bytes: Uint8Array, max: number): Map<string, Uint8Array> | null {
  const entries = new Map<string, Uint8Array>();
  let total = 0;
  const within = measure(bytes, max, (name, parts) => {
    const size = parts.reduce((n, p) => n + p.length, 0);
    total += size;
    if (total > bytes.length + max) return false;
    const whole = new Uint8Array(size);
    parts.reduce((at, p) => (whole.set(p, at), at + p.length), 0);
    entries.set(name, whole);
    return true;
  });
  return within ? entries : null;
}

function measure(bytes: Uint8Array, max: number, keep?: (name: string, parts: Uint8Array[]) => boolean): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error("zip: no directory");
  const directorySize = view.getUint32(end + 12, true);
  // Anything put before the ZIP shifts every offset in it by the same amount.
  const shift = end - directorySize - view.getUint32(end + 16, true);
  if (shift < 0) throw new Error("zip: bad directory");

  let growth = 0;
  let at = end - directorySize;
  while (at + 46 <= end && view.getUint32(at, true) === LISTED) {
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const local = shift + view.getUint32(at + 42, true);
    if (view.getUint32(local, true) !== LOCAL) throw new Error("zip: bad entry");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + packed > bytes.length) throw new Error("zip: bad entry");
    const parts: Uint8Array[] = [];
    if (method === 8) {
      let size = 0;
      const inflate = new Inflate((chunk) => {
        size += chunk.length;
        if (keep) parts.push(chunk);
      });
      for (let i = 0; i < packed; i += STEP) {
        inflate.push(bytes.subarray(start + i, start + Math.min(i + STEP, packed)), i + STEP >= packed);
        if (growth + size - packed > max) return false;
      }
      growth += Math.max(0, size - packed);
    } else if (method !== 0) throw new Error("zip: unknown packing");
    else if (keep) parts.push(bytes.subarray(start, start + packed));
    if (keep && !keep(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + view.getUint16(at + 28, true))), parts)) return false;
    at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return true;
}
