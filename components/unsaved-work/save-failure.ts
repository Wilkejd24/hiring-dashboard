/**
 * Why a save from the browser failed, so the form can say what really happened
 * instead of always blaming the connection.
 *
 * - `updated`: the page was loaded before a deploy. Its Server Action ids (new
 *   on every build) or code chunks are gone from the server; Next throws
 *   `UnrecognizedActionError` (a 404 with `x-nextjs-action-not-found: 1`) or a
 *   chunk-load error. A reload fixes it.
 * - `network`: the request never got an answer (offline, DNS, dropped).
 * - `unknown`: anything else (an unexpected server response). A reload is the
 *   best next step too.
 *
 * Pure: no React, no Next imports, so the unit test can call it directly.
 */
export type SaveFailureKind = "updated" | "network" | "unknown";

export const SAVE_FAILURE_MESSAGES: Record<SaveFailureKind, string> = {
  updated: "The app was just updated. Your changes are kept — reload to save them.",
  network: "Couldn't save. Check your connection and try again. Your changes are kept on this device.",
  unknown: "Couldn't save. Your changes are kept — reload the page and try again.",
};

// The server answered "no such action": an update, whatever the browser says about being online.
const STALE_ACTION_TEXT = [/Server Action ".*" was not found on the server/i, /failed-to-find-server-action/i];
// A code chunk failed to load: an update if online, the connection if offline.
const CHUNK_NAMES = new Set(["ChunkLoadError"]);
const CHUNK_TEXT = [
  /Loading (CSS )?chunk [\w-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
];
// What browsers put in fetch's TypeError when the request got no answer.
const NETWORK_TEXT = [/Failed to fetch/i, /NetworkError/i, /Load failed/i, /Network request failed/i, /network connection was lost/i, /ERR_INTERNET_DISCONNECTED/i];

export function saveFailureKind(error: unknown, online: boolean = typeof navigator === "undefined" ? true : navigator.onLine !== false): SaveFailureKind {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (name === "UnrecognizedActionError" || STALE_ACTION_TEXT.some((re) => re.test(message))) return "updated";
  if (!online) return "network";
  if (CHUNK_NAMES.has(name) || CHUNK_TEXT.some((re) => re.test(message))) return "updated";
  if ((name === "TypeError" || name === "AbortError") && NETWORK_TEXT.some((re) => re.test(message))) return "network";
  return "unknown";
}

export function saveFailure(error: unknown, online?: boolean): { kind: SaveFailureKind; message: string } {
  const kind = saveFailureKind(error, online);
  return { kind, message: SAVE_FAILURE_MESSAGES[kind] };
}
