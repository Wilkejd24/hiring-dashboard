import type { ActionResult } from "@/data/core/result";

export const NETWORK_FAILED = "Couldn't upload. Check your connection and try again.";
export const FORBIDDEN = "Only the hiring manager can do that.";

/**
 * Sends one file alone to the upload route, reporting its progress (E02-REQ-60, E02-UX-41).
 * With `replaces`, the file takes that document's place.
 */
export function sendFile(applicationId: string, file: File, onProgress: (percent: number) => void, replaces?: string): Promise<ActionResult<unknown>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/applications/${applicationId}/documents`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      const body = xhr.response as ActionResult<unknown> | null;
      resolve(body && typeof body === "object" && "ok" in body ? body : { ok: false, error: { code: "network", message: NETWORK_FAILED } });
    };
    xhr.onerror = () => resolve({ ok: false, error: { code: "network", message: NETWORK_FAILED } });
    const form = new FormData();
    if (replaces) form.append("replaces", replaces);
    form.append("file", file);
    xhr.send(form);
  });
}
