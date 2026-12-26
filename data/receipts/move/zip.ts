/**
 * Reads a zip one file at a time, so a backup of any size never sits in memory whole (story 21.6). Only what the old
 * app's backup uses: stored and deflated files, with the zip64 records large archives need. Client code.
 */
import { inflateSync } from "fflate";

export type ZipEntry = { name: string; method: number; packed: number; size: number; offset: number };

export class NotAZip extends Error {
  constructor() {
    super("This file isn't a zip, or it didn't download completely.");
    this.name = "NotAZip";
  }
}

/** No single file of a backup is larger than this; a zip that says otherwise is damaged. */
const MAX_ENTRY_BYTES = 512 * 1024 * 1024;

const view = async (blob: Blob, from: number, to: number) => new DataView(await blob.slice(from, to).arrayBuffer());
const u16 = (v: DataView, at: number) => v.getUint16(at, true);
const u32 = (v: DataView, at: number) => v.getUint32(at, true);
const u64 = (v: DataView, at: number) => Number(v.getBigUint64(at, true));

/** Every file in the zip, from its directory at the end. */
export async function zipEntries(blob: Blob): Promise<ZipEntry[]> {
  const tail = Math.min(blob.size, 65_557);
  const end = await view(blob, blob.size - tail, blob.size);
  let at = end.byteLength - 22;
  while (at >= 0 && u32(end, at) !== 0x06054b50) at--;
  if (at < 0) throw new NotAZip();
  let count = u16(end, at + 10);
  let length = u32(end, at + 12);
  let start = u32(end, at + 16);
  if (count === 0xffff || length === 0xffffffff || start === 0xffffffff) {
    const locator = blob.size - tail + at - 20;
    const l = locator >= 0 ? await view(blob, locator, locator + 20) : null;
    if (!l || u32(l, 0) !== 0x07064b50) throw new NotAZip();
    const where = u64(l, 8);
    const record = await view(blob, where, where + 56);
    if (record.byteLength < 56 || u32(record, 0) !== 0x06064b50) throw new NotAZip();
    count = u64(record, 32);
    length = u64(record, 40);
    start = u64(record, 48);
  }
  const dir = await view(blob, start, start + length);
  if (dir.byteLength !== length) throw new NotAZip();
  const names = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || u32(dir, p) !== 0x02014b50) throw new NotAZip();
    const nameLength = u16(dir, p + 28);
    const extraLength = u16(dir, p + 30);
    const entry = {
      name: names.decode(new Uint8Array(dir.buffer, p + 46, nameLength)),
      method: u16(dir, p + 10),
      packed: u32(dir, p + 20),
      size: u32(dir, p + 24),
      offset: u32(dir, p + 42),
    };
    // zip64: the real values follow, in this order, for whichever of them are all ones.
    let x = p + 46 + nameLength;
    const extraEnd = x + extraLength;
    while (x + 4 <= extraEnd) {
      const id = u16(dir, x);
      const size = u16(dir, x + 2);
      if (id === 1) {
        let q = x + 4;
        for (const field of ["size", "packed", "offset"] as const) {
          if (entry[field] !== 0xffffffff) continue;
          entry[field] = u64(dir, q);
          q += 8;
        }
      }
      x += 4 + size;
    }
    out.push(entry);
    p = extraEnd + u16(dir, p + 32);
  }
  return out;
}

export async function readEntry(blob: Blob, entry: ZipEntry): Promise<Uint8Array<ArrayBuffer>> {
  const head = await view(blob, entry.offset, entry.offset + 30);
  if (head.byteLength < 30 || u32(head, 0) !== 0x04034b50 || entry.size > MAX_ENTRY_BYTES) throw new NotAZip();
  const from = entry.offset + 30 + u16(head, 26) + u16(head, 28);
  const packed = new Uint8Array(await blob.slice(from, from + entry.packed).arrayBuffer());
  if (packed.byteLength !== entry.packed) throw new NotAZip();
  if (entry.method === 0) return packed;
  if (entry.method !== 8) throw new NotAZip();
  const out = inflateSync(packed, { out: new Uint8Array(entry.size) });
  if (out.byteLength !== entry.size) throw new NotAZip();
  return out as Uint8Array<ArrayBuffer>;
}
