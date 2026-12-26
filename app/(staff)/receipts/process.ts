import { decode, drawn } from "@/components/files/picture";
import { RECEIPT_PRINT_QUALITY, RECEIPT_READABLE_LONG_EDGE, RECEIPT_READABLE_PIXELS, RECEIPT_THUMBNAIL_LONG_EDGE } from "@/data/receipts/model";

/**
 * In the browser: a readable JPEG, a smaller one of it to print and a thumbnail from a photo, upright, without changing
 * the original. HEIC is turned into JPEG where the browser can open it; where it cannot, all are null and the original is
 * kept as it is.
 */

export type Copies = { readable: Blob | null; print: Blob | null; thumbnail: Blob | null };

export async function copiesOf(original: Blob): Promise<Copies> {
  try {
    const { source, width, height, done } = await decode(original);
    try {
      if (!width || !height) return { readable: null, print: null, thumbnail: null };
      const long = Math.max(width, height);
      const full = drawn(source, width, height, Math.min(1, RECEIPT_READABLE_LONG_EDGE / long, Math.sqrt(RECEIPT_READABLE_PIXELS / (width * height))));
      const readable = (await full?.(0.85)) ?? null;
      const print = (await full?.(RECEIPT_PRINT_QUALITY)) ?? null;
      const thumbnail = (await drawn(source, width, height, Math.min(1, RECEIPT_THUMBNAIL_LONG_EDGE / long))?.(0.7)) ?? null;
      return { readable, print, thumbnail };
    } finally {
      done();
    }
  } catch {
    return { readable: null, print: null, thumbnail: null };
  }
}
