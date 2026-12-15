import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { errorFields } from "./log";

/**
 * Writes a ZIP as a stream with fflate (stories 6.8, 6.9, INV-7). Pull-driven:
 * the next input chunk is read only when the reader asks for more output, so a
 * Worker holds one file chunk at a time, never every file at once. Pure: no
 * platform API.
 */

/** One entry: text is deflated; a file's bytes are stored as they are (most are already compressed). */
export type ZipInput =
  | { name: string; text: string }
  | { name: string; bytes: () => Promise<ReadableStream<Uint8Array>> };

const encoder = new TextEncoder();

/** Streams `entries` as one ZIP. An entry or source that throws errors the stream (no half ZIP looks whole). */
export function zipStream(entries: AsyncIterable<ZipInput>, mtime: Date = new Date()): ReadableStream<Uint8Array> {
  const out: Uint8Array[] = [];
  let failure: unknown = null;
  let done = false;
  const zip = new Zip((error, chunk, final) => {
    if (error) failure = error;
    else out.push(chunk);
    if (final) done = true;
  });

  async function* chunks(): AsyncGenerator<Uint8Array> {
    for await (const entry of entries) {
      if ("text" in entry) {
        const file = new ZipDeflate(entry.name, { level: 6 });
        file.mtime = mtime;
        zip.add(file);
        file.push(encoder.encode(entry.text), true);
      } else {
        const file = new ZipPassThrough(entry.name);
        file.mtime = mtime;
        zip.add(file);
        const reader = (await entry.bytes()).getReader();
        let read = false;
        try {
          for (;;) {
            const { value, done: ended } = await reader.read();
            if (ended) break;
            if (value.byteLength > 0) file.push(value, false);
            if (failure) throw failure;
            yield* out.splice(0);
          }
          read = true;
        } finally {
          // Cancelled or failed midway: stop the source too (an R2 body otherwise stays open).
          if (!read) await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        file.push(new Uint8Array(0), true);
      }
      if (failure) throw failure;
      yield* out.splice(0);
    }
    zip.end();
    if (failure) throw failure;
    if (!done) throw new Error("zip did not finish");
    yield* out.splice(0);
  }

  const source = chunks();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await source.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        // The response has already started: log the failure (kind and code only) so a cut-off download is visible.
        console.error("zip_stream.failed", errorFields(error));
        controller.error(error);
      }
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}

const UNSAFE = /[\u0000-\u001f\u007f/\\:*?"<>|]/g;
const NAME_MAX = 120;

/**
 * A file name safe inside a ZIP on macOS, Windows and Linux: no path
 * separators, reserved or control characters, no leading dots or spaces, at
 * most 120 characters with its extension kept. Never empty.
 */
export function safeZipName(name: string): string {
  let safe = name.normalize("NFC").replace(UNSAFE, "_").replace(/^[\s.]+/, "").replace(/[\s.]+$/, "");
  if (!safe) return "file";
  const chars = [...safe];
  if (chars.length > NAME_MAX) {
    const dot = safe.lastIndexOf(".");
    const ext = dot > 0 ? [...safe.slice(dot)] : [];
    const keepExt = ext.length > 0 && ext.length <= 16 ? ext : [];
    safe = chars.slice(0, NAME_MAX - keepExt.length).join("") + keepExt.join("");
  }
  return safe;
}
