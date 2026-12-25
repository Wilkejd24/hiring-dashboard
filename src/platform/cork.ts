/**
 * Story 19.12: `pg` sends a statement as five small messages and asks its socket to hold them (`cork`) until the last,
 * so they leave as one write. The Workers socket `pg` uses there (pg-cloudflare) has no `cork`, so each was a write of
 * its own, the largest single cost of a page in the Worker. This gives it one. A socket that has `cork` is left alone.
 */
type Done = (error?: unknown) => void;
type Corkable = {
  write(data: Uint8Array, encoding?: unknown, done?: Done): unknown;
  cork?: () => void;
  uncork?: () => void;
};

export function corkWrites(stream: Corkable): void {
  if (typeof stream.cork === "function") return;
  const write = stream.write.bind(stream);
  let held: { data: Uint8Array; done?: Done }[] | null = null;
  stream.cork = () => {
    held ??= [];
  };
  stream.uncork = () => {
    const sent = held;
    held = null;
    if (!sent?.length) return;
    write(Buffer.concat(sent.map((s) => s.data)), "utf8", (error) => sent.forEach((s) => s.done?.(error)));
  };
  stream.write = (data, encoding, done) => {
    if (!held) return write(data, encoding, done);
    held.push({ data, done: typeof encoding === "function" ? (encoding as Done) : done });
    return true;
  };
}
