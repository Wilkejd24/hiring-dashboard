/** A PDF as base64 for an email's attachment, up to a size. */

/**
 * The whole file as base64 for an email's attachment, in pieces that follow each other, or null when it is larger than
 * `most` bytes. Each piece is turned into text as it comes and let go, so the file is held once.
 */
export async function base64Within(stream: ReadableStream<Uint8Array>, most: number): Promise<string[] | null> {
  const reader = stream.getReader();
  const pieces: string[] = [];
  let total = 0;
  let left = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > most) {
      await reader.cancel();
      return null;
    }
    // Base64 is made of threes: what is over waits for the next piece.
    const need = left.byteLength ? Math.min(3 - left.byteLength, value.byteLength) : 0;
    const head = new Uint8Array(left.byteLength + need);
    head.set(left);
    head.set(value.subarray(0, need), left.byteLength);
    if (head.byteLength === 3 || !head.byteLength) {
      const whole = need + Math.floor((value.byteLength - need) / 3) * 3;
      pieces.push(text64(head), text64(value.subarray(need, whole)));
      left = value.slice(whole);
    } else left = head;
  }
  pieces.push(text64(left));
  return pieces;
}

const text64 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("base64");
