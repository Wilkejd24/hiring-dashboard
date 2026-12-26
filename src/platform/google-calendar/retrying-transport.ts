// Chooses the real or the fake transport, and retries a call Google could not answer.

import type { GoogleTransport } from "./transport";
import { fakeTransport } from "./fake-transport";
import { realTransport } from "./real-transport";
import { GoogleCalendarError } from "./errors";

// ---------------------------------------------------------------------------
// The client: retries and the connection

let testTransport: GoogleTransport | null = null;

/** Tests swap the transport (a fake object); null puts the real one back. */
export function setGoogleCalendarServiceForTests(fake: GoogleTransport | null): void {
  testTransport = fake;
}

export function transport(): GoogleTransport {
  if (testTransport) return testTransport;
  return process.env.GOOGLE_CALENDAR_TRANSPORT === "fake" ? fakeTransport : realTransport;
}

let retryDelays: number[] = [500, 1000];

/** Tests shorten the waits between retries. */
export function setRetryDelaysForTests(delays: number[] | null): void {
  retryDelays = delays ?? [500, 1000];
}

/** E14: a 429, a 5xx or a rate-limit 403 (all `unavailable`) is tried twice more, after 0.5 and 1 second. */
export async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (caught) {
      if (!(caught instanceof GoogleCalendarError) || caught.kind !== "unavailable" || attempt >= retryDelays.length) throw caught;
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}
