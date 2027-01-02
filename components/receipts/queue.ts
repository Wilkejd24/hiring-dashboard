import { sniffPictureOrPdf } from "@/data/core/file-kind";
import { RECEIPT_FILE_MAX_BYTES, RECEIPT_TOO_LARGE, RECEIPT_WRONG_TYPE } from "@/data/receipts/model";
import { copiesOf } from "./process";

/**
 * Photos on their way up (old app, src/lib/upload-queue.ts). A chosen file is written to the phone (IndexedDB) before
 * anything else, so closing the page never loses it, and is removed only once the server has it. Each waiting upload
 * belongs to the person who took it: it is listed and sent only while they are the one signed in. The ids are made
 * here, so sending the same upload twice adds nothing.
 */

export type Waiting = {
  id: string;
  receiptId: string;
  append: boolean;
  owner: string;
  files: { id: string; name: string; blob: Blob }[];
  createdAt: number;
  /** Set when the server turned it down; it then waits for Retry or Remove. */
  error?: string;
};

export const QUEUE_CHANGED = "receipts:queue";

const changed = () => window.dispatchEvent(new CustomEvent(QUEUE_CHANGED));

/** Without IndexedDB (some private windows) an upload lives only as long as the page. */
const memory = new Map<string, Waiting>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("receipts-waiting", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("uploads", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("uploads", mode);
      const request = run(transaction.objectStore("uploads"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function put(item: Waiting) {
  try {
    await store("readwrite", (s) => s.put(item));
    memory.delete(item.id);
  } catch {
    memory.set(item.id, item);
  }
  changed();
}

export async function remove(id: string) {
  memory.delete(id);
  try {
    await store("readwrite", (s) => s.delete(id));
  } catch {
    // Nothing was stored.
  }
  changed();
}

export async function waitingFor(owner: string): Promise<Waiting[]> {
  let stored: Waiting[] = [];
  try {
    stored = await store("readonly", (s) => s.getAll() as IDBRequest<Waiting[]>);
  } catch {
    // Memory only.
  }
  return [...stored, ...memory.values()].filter((w) => w.owner === owner).sort((a, b) => a.createdAt - b.createdAt);
}

/** Why a chosen file cannot be a receipt, or null. The server checks the same again. */
export async function refusalOf(file: Blob): Promise<string | null> {
  if (file.size > RECEIPT_FILE_MAX_BYTES) return RECEIPT_TOO_LARGE;
  return sniffPictureOrPdf(new Uint8Array(await file.slice(0, 16).arrayBuffer())) ? null : RECEIPT_WRONG_TYPE;
}

export async function keep(owner: string, files: File[], receiptId: string = crypto.randomUUID(), append = false): Promise<Waiting> {
  const item: Waiting = {
    id: crypto.randomUUID(),
    receiptId,
    append,
    owner,
    files: files.map((f) => ({ id: crypto.randomUUID(), name: f.name, blob: f })),
    createdAt: Date.now(),
  };
  await put(item);
  return item;
}

export type Sent = { state: "sent"; read: boolean } | { state: "waiting" } | { state: "refused"; message: string };

async function sendNow(item: Waiting): Promise<Sent> {
  let read = false;
  for (const [index, file] of item.files.entries()) {
    const body = new FormData();
    body.set("owner", item.owner);
    body.set("receiptId", item.receiptId);
    body.set("fileId", file.id);
    body.set("append", item.append ? "1" : "0");
    body.set("last", index === item.files.length - 1 ? "1" : "0");
    body.set("original", file.blob, "original");
    const { readable, print, thumbnail } = await copiesOf(file.blob);
    if (readable) body.set("readable", readable, "readable.jpg");
    if (print) body.set("print", print, "print.jpg");
    if (thumbnail) body.set("thumbnail", thumbnail, "thumbnail.jpg");
    let response: Response;
    let answer: { ok?: boolean; data?: { read?: boolean }; error?: { message?: string } } | null;
    try {
      response = await fetch("/receipts/upload", { method: "POST", body });
      answer = await response.json().catch(() => null);
    } catch {
      return { state: "waiting" };
    }
    if (answer?.ok) {
      read = answer.data?.read === true;
      continue;
    }
    // Its receipt was deleted: there is nothing left to send it to, and nothing to tell.
    if (response.status === 410) break;
    // Signed out, someone else signed in, or the server is having trouble: it waits and is sent later.
    if (response.status === 401 || response.status >= 500 || response.status < 400) return { state: "waiting" };
    const message = answer?.error?.message ?? "The server turned this file down.";
    await put({ ...item, error: message });
    return { state: "refused", message };
  }
  await remove(item.id);
  return { state: "sent", read };
}

/** One upload at a time, across tabs. */
function alone<T>(run: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request("receipts-upload", run) as Promise<T>) : run();
}

/** Sends one upload now. It may already have gone, sent by another tab. */
export function send(item: Waiting): Promise<Sent> {
  return alone(async () => {
    const still = (await waitingFor(item.owner)).find((w) => w.id === item.id);
    if (!still) return { state: "sent", read: true } as Sent;
    if (!navigator.onLine) return { state: "waiting" } as Sent;
    return sendNow({ ...still, error: undefined });
  });
}

/** Asks for one receipt to be read. Uploading never waits for this. */
export async function requestReading(id: string): Promise<string | null> {
  try {
    const response = await fetch("/receipts/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const answer = (await response.json().catch(() => null)) as { ok?: boolean; data?: { state?: string } } | null;
    return answer?.ok ? (answer.data?.state ?? null) : null;
  } catch {
    return null;
  }
}
