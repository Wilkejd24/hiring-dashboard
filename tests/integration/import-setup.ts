// Shared setup for the import tests.

import { afterEach, beforeEach, vi } from "vitest";
import { confirmImport } from "@/data/access/import-confirm";
import { previewImport } from "@/data/access/import";
import { getRole } from "@/data/access/roles";
import { documentMediaTypes } from "@/data/core/document-types";
import { document } from "@/data/core/schema";
import { application } from "@/data/hiring/schema";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { setOcrServiceForTests } from "@/data/platform/ocr";
import { actorFor, addUser, openRole, resetDatabase } from "./helpers";
import { fixtureBytes } from "../fixtures/drive-folder";

export const { PDF, ZIPPED, enc } = fixtureBytes;

export const HEADER = "name,email address,phone,source,stage,outcome,decision date,screening sort";

export const ENUMS = new Set<string>([...documentMediaTypes, "candidate.import", "draft", "open", "closed", "filled", "on_hold", "imported", "added"]);

export type Actor = Parameters<typeof previewImport>[0];

export type Choices = { stages?: Record<string, string>; outcomes?: Record<string, string> };

export const csvOf = (...rows: string[]) => ({ text: `${[HEADER, ...rows].join("\n")}\n`, name: "export.csv" });

export const entriesOf = (zip: Uint8Array) => {
  // The browser's listing: the same code the server uses.
  return import("@/data/core/import-zip").then((m) => m.listZip(zip));
};

export async function previewOk(actor: Actor, roleId: string, csv: { text: string; name: string }, choices: Choices = {}, zip?: Uint8Array) {
  const result = await previewImport(actor, roleId, {
    csv,
    choices: JSON.stringify(choices),
    entries: JSON.stringify(zip ? await entriesOf(zip) : []),
  });
  if (!result.ok) throw new Error(`preview failed: ${JSON.stringify(result)}`);
  return result.data;
}

export function confirm(actor: Actor, roleId: string, csv: { text: string; name: string }, choices: Choices = {}, zip: Uint8Array | null = null, assignments: Record<string, number> = {}) {
  return confirmImport(actor, roleId, { csv, choices: JSON.stringify(choices), assignments: JSON.stringify(assignments), zip });
}

export async function confirmOk(...args: Parameters<typeof confirm>) {
  const result = await confirm(...args);
  if (!result.ok) throw new Error(`confirm failed: ${JSON.stringify(result)}`);
  return result.data;
}

export async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

export async function stagesOf(actor: Actor, roleId: string) {
  const page = await getRole(actor, roleId);
  return page!.role.currentVersion.definition.stages;
}

export async function setup() {
  const who = await people();
  const role = await openRole(who.hm, "Worship Director");
  const stages = await stagesOf(who.hm, role.id);
  return { ...who, role, stages };
}

export const apps = () => getDb().select().from(application);

export const docs = () => getDb().select().from(document);

export let store: ReturnType<typeof memoryFileStore>;

/** The mocks' state belongs to each test file, which hands it in. */
export function suiteHooks({ faults }: { faults: { htmlThrowsOn: string | null; confirmThrows: boolean } }) {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });

  afterEach(() => {
    setFileStoreForTests(null);
    setAfterResponseForTests(null);
    setOcrServiceForTests(undefined);
    faults.htmlThrowsOn = null;
    faults.confirmThrows = false;
    vi.restoreAllMocks();
  });
}
