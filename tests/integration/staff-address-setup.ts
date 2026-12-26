// Shared setup for the staff address tests.

import { afterEach, vi } from "vitest";
import worker from "@/worker";
import openNext from "./stubs/open-next-worker";

/** Story 19.13: staff have their own address once `STAFF_URL` is set; until then nothing changes. */

export const JOBS = "https://jobs.example.org";

export const STAFF = "https://staff.example.org";

export const ON = { BETTER_AUTH_URL: JOBS, STAFF_URL: STAFF };

export const OFF = { BETTER_AUTH_URL: JOBS };

export const SESSION = "__Secure-better-auth.session_token=x";

/** The Worker's answer, and the request the app got (null when it never ran). */
export async function ask(env: object, url: string, init: RequestInit = {}) {
  const app = vi.spyOn(openNext, "fetch");
  app.mockClear();
  const response = await worker.fetch(new Request(url, init), env as CloudflareEnv, { waitUntil: () => {} });
  return { response, app: (app.mock.calls[0]?.[0] as Request | undefined) ?? null, to: response.headers.get("location") };
}

export const post = (headers: Record<string, string> = {}): RequestInit => ({ method: "POST", headers, body: "x" });

export function setUpFile() {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
}
