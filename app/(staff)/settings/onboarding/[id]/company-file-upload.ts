// Sends one file to attach to a task on a template.

import type { ActionResult } from "@/data/core/result";

/** POSTs one file to the template files route; the answer is the JSON `ActionResult`. */
export async function uploadCompanyFile(file: File): Promise<ActionResult<{ id: string; fileName: string; byteSize: number }>> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch("/settings/onboarding/files", { method: "POST", body });
  return (await response.json()) as ActionResult<{ id: string; fileName: string; byteSize: number }>;
}
