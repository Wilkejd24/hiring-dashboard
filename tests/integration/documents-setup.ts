// Shared setup for the document tests.

import { afterEach, beforeEach } from "vitest";
import { uploadDocument } from "@/data/access/documents";
import { documentMediaTypes } from "@/data/core/document-types";
import { dispositions } from "@/data/core/file-link";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";

export const enc = (text: string) => new TextEncoder().encode(text);

export const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
};

export const PDF = enc("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const RESUME = { name: "Resume.pdf", bytes: PDF };

export const COVER = { name: "Cover letter.docx", bytes: join(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), enc("word/document.xml")) };

export const REFERENCE = { name: "Reference.pdf", bytes: join(PDF, enc("reference")) };

export const WORD97 = { name: "Old letter.doc", bytes: new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]) };

export const PNG = { name: "Certificate photo.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) };

export const EXE = { name: "setup.exe", bytes: join(enc("MZ"), new Uint8Array(64)) };

export const EXE_AS_PDF = { name: "Resume (2).pdf", bytes: EXE.bytes };

/** Every value an audit detail may hold besides ids and counts (AD-15). */
export const ENUMS = new Set<string>([...documentMediaTypes, ...dispositions, "added", "imported", "applied", "open", "draft"]);

export async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

export async function samProfile() {
  const who = await people();
  const role = await openRole(who.hm);
  const applicationId = await addCandidateOk(who.hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { ...who, role, applicationId };
}

export async function uploadOk(actor: Parameters<typeof uploadDocument>[0], applicationId: string, file: { name: string; bytes: Uint8Array }) {
  const result = await uploadDocument(actor, applicationId, file);
  if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
  return result.data;
}

export async function readAll(stream: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export let store: ReturnType<typeof memoryFileStore>;

export const setStore = (next: ReturnType<typeof memoryFileStore>) => {
  store = next;
};

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });

  afterEach(() => setFileStoreForTests(null));
}
