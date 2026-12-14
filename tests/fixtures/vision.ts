import { readFile } from "node:fs/promises";

/**
 * Replays recorded Google Cloud Vision responses (story 2.5). Tests never call
 * Vision: `replayFetch` stands in for `fetch` and records each call.
 */

/** A recorded `files:annotate` response for a 2-page scanned reference letter (Vision v1 discovery schema, revision 20261211). */
export async function recordedVisionResponse(): Promise<string> {
  return readFile("tests/fixtures/vision/files-annotate-reference-letter.json", "utf8");
}

export type ReplayCall = { url: string; init: RequestInit };

/** A fetch that answers every call with `body` and records it. */
export function replayFetch(body: string, status = 200) {
  const calls: ReplayCall[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetchImpl, calls };
}
