/** The browser's calls for moving from the old receipt app, and loading the library that opens its database. */
import type { ActionResult } from "@/data/core/result";
import type { SqlJs } from "@/data/receipts/move/backup";

const BASE = "/settings/receipts/move";

export class StepFailed extends Error {}

async function answer<T>(send: () => Promise<Response>): Promise<T> {
  let result: ActionResult<T>;
  try {
    result = (await (await send()).json()) as ActionResult<T>;
  } catch {
    throw new StepFailed("Couldn't reach the portal. Check your connection and try again; it carries on where it stopped.");
  }
  if (!result.ok) throw new StepFailed(result.error.message);
  return result.data;
}

export const step = <T>(name: string, body: string = "") =>
  answer<T>(() => fetch(`${BASE}/step?step=${name}`, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body }));

export function sendFile(fileId: string, slot: string, bytes: Uint8Array<ArrayBuffer>) {
  const form = new FormData();
  form.set("fileId", fileId);
  form.set("slot", slot);
  form.set("file", new Blob([bytes]));
  return answer<{ stored: boolean }>(() => fetch(`${BASE}/file`, { method: "POST", body: form }));
}

type InitSqlJs = (config: { locateFile: () => string }) => Promise<SqlJs>;

let loading: Promise<SqlJs> | null = null;

/** sql.js, served from `public/sqljs/` and loaded only when a backup is chosen. */
export function sqlJs(): Promise<SqlJs> {
  loading ??= new Promise<InitSqlJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/sqljs/sql-wasm.js";
    script.onload = () => resolve((window as unknown as { initSqlJs: InitSqlJs }).initSqlJs);
    script.onerror = () => reject(new StepFailed("Couldn't load. Check your connection and try again."));
    document.head.append(script);
  })
    .then((init) => init({ locateFile: () => "/sqljs/sql-wasm.wasm" }))
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}
