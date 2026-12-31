// Story 22.13: people, requests and made-up files for the attachment tests. Every name and address is made up.
import { sql } from "drizzle-orm";
import type { UserActor } from "@/data/access";
import { uploadAttachment } from "@/data/access/attachment-uploads";
import { sayYes } from "@/data/access/communications-answers";
import { sendRequest } from "@/data/access/communications-asking";
import { declineRequest, listMyRequests } from "@/data/access/communications-requests";
import type { AttachmentInput } from "@/data/communications/attachment-model";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "../helpers";

/** A Thursday in church time. */
export const NOW = new Date("2026-12-24T18:00:00Z");

const head = (bytes: number[] | string, size = 64) => {
  const out = new Uint8Array(size).fill(7);
  out.set(typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes);
  return out;
};
export const FILES = {
  jpeg: () => head([0xff, 0xd8, 0xff, 0xe0]),
  png: () => head([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pdf: () => head("%PDF-1.7\n"),
  zip: () => head([0x50, 0x4b, 0x03, 0x04]),
  svg: () => new TextEncoder().encode('<?xml version="1.0"?>\n<!-- made up -->\n<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  program: () => head("MZ\u0090\u0000"),
};

export const DESIGN: Answers = { ...blankAnswers(), needs: ["design"], text: { about: "Neighbors" }, lists: { pieces: ["slides"] } };
export const ask = (over: Partial<RequestInput> = {}): RequestInput => ({ what: "Soup Supper", audience: "Families", when: "date", date: "2027-03-14", note: "", answers: DESIGN, askedBy: "", ...over });

export type People = { admin: UserActor; lead: UserActor; sam: UserActor; riley: UserActor; jo: UserActor };
export let files: ReturnType<typeof memoryFileStore>;

/** sam asks, lead handles requests, riley is another member of staff, jo gets the job. */
export async function setUp(): Promise<People> {
  await resetDatabase();
  files = memoryFileStore();
  setFileStoreForTests(files);
  const person = async (name: string, appRole: "admin" | "staff" = "staff") => actorFor(await addUser({ email: `${name}@example.org`, name: `${name} Example`, appRole }));
  const admin = await person("ada", "admin");
  const sam = await person("sam");
  const riley = await person("riley");
  const jo = await person("jo");
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  await setCommunicationsManager(avery.id, true);
  const lead = actorFor({ ...avery, communicationsAccess: true });
  // Brings the actors held so far up to date.
  await giveCommunicationsTo("everyone");
  return { admin, lead, sam, riley, jo };
}

export async function upload(actor: UserActor, over: Partial<{ spot: string; name: string; bytes: Uint8Array; small: Uint8Array | null }> = {}) {
  return uploadAttachment(actor, { spot: "extra", name: "template.pdf", bytes: FILES.pdf(), small: null, ...over });
}
export async function picked(actor: UserActor, over: Parameters<typeof upload>[1] = {}) {
  const result = await upload(actor, over);
  if (!result.ok) throw new Error(result.error.message);
  return result.data.id;
}

export const item = (id: string, spot: "inspiration" | "extra" = "extra", note = ""): AttachmentInput => ({ id, spot, note });
export const linkTo = (link: string, spot: "inspiration" | "extra" = "extra", note = ""): AttachmentInput => ({ link, spot, note });

export async function sent(actor: UserActor, items: AttachmentInput[] = [], over: Partial<RequestInput> = {}) {
  const result = await sendRequest(actor, ask({ attachments: { items, removed: [] }, ...over }), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
}
export const stampFor = async (actor: UserActor, id: string) => (await listMyRequests(actor)).find((r) => r.id === id)!.stamp;

export async function accept(p: People, id: string, owner = p.jo) {
  const result = await sayYes(p.lead, id, await stampFor(p.sam, id), { level: 0, placeIds: [], when: "event", date: "", weeks: "", jobs: [{ kind: "design", ownerId: owner.userId, dueOn: "" }], line: "" }, NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
}
export async function decline(p: People, id: string) {
  const result = await declineRequest(p.lead, id, await stampFor(p.sam, id), "Not this year.");
  if (!result.ok) throw new Error(result.error.message);
}

export const attachmentRows = async () => (await ownerDb().execute(sql`SELECT * FROM communication_attachment ORDER BY spot, position, created_at`)).rows as { id: string; request_id: string | null; spot: string; name: string; link: string | null; note: string; storage_key: string | null; thumbnail_key: string | null }[];
export const queued = async () => (await ownerDb().execute(sql`SELECT storage_key FROM storage_deletion`)).rows.map((r) => r.storage_key as string);
export const failed = (code: string) => ({ ok: false, error: { code } });
