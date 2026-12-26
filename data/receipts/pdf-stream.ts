/** Writes a PDF out piece by piece, reading each photo only when its turn comes. */

import { PDFDocument, PDFRef } from "pdf-lib";

export type Photo = { load: () => Promise<Uint8Array | null>; width: number; height: number; channels: number };

/** The file, object by object: what pdf-lib holds, then each photo as it is read. */
export async function* write(doc: PDFDocument, photos: { ref: PDFRef; photo: Photo }[]): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const offsets = new Map<number, number>();
  let at = 0;
  const count = (chunk: Uint8Array) => {
    at += chunk.byteLength;
    return chunk;
  };
  yield count(new Uint8Array([...encoder.encode("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    const head = encoder.encode(`${ref.objectNumber} 0 obj\n`);
    const tail = encoder.encode("\nendobj\n");
    const chunk = new Uint8Array(head.length + object.sizeInBytes() + tail.length);
    chunk.set(head);
    const written = object.copyBytesInto(chunk, head.length);
    chunk.set(tail, head.length + written);
    offsets.set(ref.objectNumber, at);
    yield count(chunk);
  }
  for (const { ref, photo } of photos) {
    // A photo gone since the pages were laid out fails the whole file, rather than sending one with a hole in it.
    const bytes = await photo.load();
    if (!bytes) throw new Error("receipt.packet_photo_missing");
    offsets.set(ref.objectNumber, at);
    yield count(
      encoder.encode(
        `${ref.objectNumber} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${photo.width} /Height ${photo.height} /ColorSpace ${photo.channels === 1 ? "/DeviceGray" : "/DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.byteLength} >>\nstream\n`,
      ),
    );
    yield count(bytes);
    yield count(encoder.encode("\nendstream\nendobj\n"));
  }
  const size = Math.max(...offsets.keys()) + 1;
  const entry = (n: number) => (offsets.has(n) ? `${String(offsets.get(n)).padStart(10, "0")} 00000 n \n` : "0000000000 65535 f \n");
  const table = Array.from({ length: size }, (_, n) => entry(n)).join("");
  const { Root, Info } = doc.context.trailerInfo;
  yield encoder.encode(`xref\n0 ${size}\n${table}trailer\n<< /Size ${size} /Root ${Root} ${Info ? `/Info ${Info} ` : ""}>>\nstartxref\n${at}\n%%EOF\n`);
}

export function streamOf(chunks: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}
