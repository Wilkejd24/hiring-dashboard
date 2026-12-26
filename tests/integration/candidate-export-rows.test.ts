// Every row and document of the candidate is in the ZIP.

import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { exportCandidate } from "@/data/access/exports";
import { CANDIDATE_EXPORT_TABLE_NAMES, documentPath } from "@/data/records/candidate-export";
import { nonIdDetails } from "./helpers";
import { bodyBytes, setup, exported, suiteHooks } from "./candidate-export-setup";

describe("candidate export", () => {
  suiteHooks();

  it("E06-REQ-16, 17, 19, 20: the ZIP holds every row of the candidate, nothing of another, every document's bytes, and one event with counts", async () => {
    const { hm, alma, tokensA, tokensB, files, seededA, seededB, a1, a2 } = await setup();
    const now = new Date("2026-12-15T18:30:00Z");
    const result = await exportCandidate(hm, alma, now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileName).toBe(`candidate-${alma.replace(/-/g, "").slice(-8)}-2026-12-15.zip`);

    const zip = unzipSync(await bodyBytes(result.body));
    const names = Object.keys(zip).sort();
    const docIds = seededA.flatMap((s) => s.docIds);
    expect(names).toEqual(expect.arrayContaining(["README.txt", "record.json"]));
    expect(names.filter((n) => n.startsWith("documents/"))).toHaveLength(docIds.length);

    const raw = strFromU8(zip["record.json"]);
    const record = JSON.parse(raw);

    // Every table of the export was seeded, and every row of A is in the JSON.
    for (const table of CANDIDATE_EXPORT_TABLE_NAMES) {
      expect(tokensA.get(table), `seeded ${table}`).toBeTruthy();
      for (const token of tokensA.get(table)!) expect(raw, `${table}: ${token}`).toContain(token);
    }
    // Epic 14: each application's interviews carry their interviewers' names.
    const interviewed = record.applications.flatMap((a: { interviews: { title: string; via: string; interviewers: { userName: string }[] }[] }) => a.interviews);
    expect(interviewed).toHaveLength(2);
    for (const i of interviewed) {
      expect(i.via).toBe("ics");
      expect(i.interviewers.map((x: { userName: string }) => x.userName)).toEqual(["Hana Manager"]);
    }
    // Nothing of B: no id, no text, no hold.
    for (const [table, list] of tokensB) {
      for (const token of list) if (token !== "background_check") expect(raw, `B's ${table}: ${token}`).not.toContain(token);
    }
    expect(raw).not.toContain("BRAVO");
    expect(raw).not.toContain("Role three dispute");
    // Token hashes and search vectors never leave.
    for (const s of [...seededA, ...seededB]) expect(raw).not.toContain(s.tokenHash);
    expect(raw).not.toContain("tokenHash");
    expect(raw).not.toMatch(/"search"/);

    // Shape: the person, both applications with role, stage and names of staff who acted.
    expect(record).toMatchObject({ format: "hiring-dashboard/candidate-record", exportedAt: now.toISOString(), exportedBy: { id: hm.userId, name: "Hana Manager" } });
    expect(record.person).toMatchObject({ id: alma, name: "Alma Alpha", email: "alma@example.org" });
    expect(record.applications.map((a: { id: string }) => a.id).sort()).toEqual([a1, a2].sort());
    const app1 = record.applications.find((a: { id: string }) => a.id === a1);
    expect(app1.role).toMatchObject({ title: "Organist", status: "open" });
    expect(app1.stage.name).toEqual(expect.any(String));
    expect(app1.setupVersion).toBe(1);
    expect(app1.notes[0]).toMatchObject({ body: "ALPHA1 note body", authorUserName: "Hana Manager" });
    expect(app1.notes[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(app1.history.some((h: { kind: string }) => h.kind === "added")).toBe(true);
    expect(app1.candidateSteps[0].submissions).toHaveLength(1);
    expect(app1.messages[0]).toMatchObject({ sentByName: "Hana Manager" });
    expect(app1.committeeFeedback[0]).toMatchObject({ body: "ALPHA1 committee feedback", recordedByName: "Hana Manager" });
    expect(app1.votes[0]).toMatchObject({ body: "committee", outcome: "recommended", recordedByName: "Hana Manager" });
    expect(app1.shareLinks[0]).toMatchObject({ label: "ALPHA1 committee", addedByName: "Hana Manager" });
    expect(app1.personalLinks[0]).not.toHaveProperty("tokenHash");
    expect(record.legalHolds).toHaveLength(2);
    expect(record.legalHolds.find((h: { scope: string }) => h.scope === "person")).toMatchObject({ releasedByName: "Ada Admin", reason: "ALPHA hold reason" });
    // A role hold's reason can name other people: the candidate's export says only that it exists.
    const roleHold = record.legalHolds.find((h: { scope: string }) => h.scope === "role");
    expect(roleHold).toBeDefined();
    expect(roleHold).not.toHaveProperty("reason");
    expect(JSON.stringify(record)).not.toContain("Role two dispute");

    // Documents: removed ones too, flagged; each file's exact bytes under its id and a safe name.
    expect(record.documents).toHaveLength(docIds.length);
    for (const d of record.documents) {
      expect(d.file).toBe(documentPath(d.id, d.fileName));
      expect(d.file.split("/")).toHaveLength(2);
      expect(d.fileMissing).toBe(false);
      expect(zip[d.file]).toEqual(files.get(d.id));
    }
    expect(record.documents.filter((d: { removed: boolean }) => d.removed)).toHaveLength(2);
    expect(record.documents.find((d: { removed: boolean }) => d.removed)).toMatchObject({ removedByName: "Hana Manager" });
    expect(names.some((n) => n.includes("Müller"))).toBe(true);

    const readme = strFromU8(zip["README.txt"]);
    expect(readme).toContain("Hana Manager");
    expect(readme).toContain(now.toISOString());
    expect(readme).toContain("1 year");

    // E06-REQ-20: one event, ids and counts only. The audit log is not exported.
    const events = await exported();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "person", recordId: alma });
    expect(events[0].details).toEqual({ scope: "candidate", personId: alma, applicationCount: 2, documentCount: 4 });
    expect(nonIdDetails(events[0].details, new Set(["candidate"]))).toEqual([]);
    expect(raw).not.toContain(events[0].id);
  });
});
