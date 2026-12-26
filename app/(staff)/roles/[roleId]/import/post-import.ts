/** Sends the import's preview or confirm request, and turns a lost answer into a "network" result. */
import type { ActionResult } from "@/data/core/result";

const NETWORK_FAILED = "Couldn't reach the server. Check your connection and try again.";

export async function post<T>(roleId: string, step: "preview" | "confirm", form: FormData): Promise<ActionResult<T>> {
  try {
    // The step is in the URL too, so a refusal recorded before the body is read names it (E02-REQ-43).
    const response = await fetch(`/imports/${roleId}?step=${step}`, { method: "POST", body: form });
    const body = (await response.json().catch(() => null)) as ActionResult<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return { ok: false, error: { code: "network", message: NETWORK_FAILED } };
  } catch {
    return { ok: false, error: { code: "network", message: NETWORK_FAILED } };
  }
}
