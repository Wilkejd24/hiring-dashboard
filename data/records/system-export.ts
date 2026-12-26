import { asc, count, inArray } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { messageTemplate } from "@/data/comms/schema";
import { document, person, user } from "@/data/core/schema";
import { portalLink, portalNotice } from "@/data/core/portal-schema";
import type { ZipInput } from "@/data/core/zip-stream";
import { RETENTION_PERIOD_LABEL } from "@/data/hiring/retention";
import { application, interviewTemplate, interviewTemplateInterviewer, legalHold, role, roleSetupVersion, roleTeamMember, shareLink, shareLinkViewer, onboardingGoodToKnow } from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { candidateZipEntries, type ExportMeta, type OpenStoredFile } from "./candidate-zip";
import { serialize, type Json, type Row } from "./export-row-json";
import { type CandidateRecord } from "./candidate-export";

/**
 * The whole-system export (story 6.9, E06-REQ-18, 19, INV-7): the church's
 * own records (roles with their setup versions, share links and viewers and
 * role holds; message templates; staff users) read in one transaction, and
 * the list of every candidate, each then written exactly as story 6.8's
 * single export under `candidates/<person id>/`. Never sessions, accounts,
 * sign-in links, token hashes or the audit log.
 */

export type SystemSnapshot = {
  roles: Json[];
  templates: Json[];
  interviewTemplates: Json[];
  users: Json[];
  /** Story 19.3: the portal home's links and pinned notice. */
  portal: { links: Json[]; notice: Json | null };
  /** Story 20.1: the questions and answers on every new hire's page. */
  goodToKnow: Json | null;
  personIds: string[];
  counts: { roleCount: number; templateCount: number; userCount: number; candidateCount: number; applicationCount: number; documentCount: number };
};

/** Reads everything except the candidates' records, which are read one at a time while the ZIP is written. */
export async function systemSnapshotTx(tx: Tx): Promise<SystemSnapshot> {
  const roles = await tx.select().from(role).orderBy(asc(role.createdAt), asc(role.id));
  const roleIds = roles.map((r) => r.id);
  const team = roleIds.length ? await tx.select().from(roleTeamMember).where(inArray(roleTeamMember.roleId, roleIds)).orderBy(asc(roleTeamMember.userId)) : [];
  const versions = roleIds.length ? await tx.select().from(roleSetupVersion).where(inArray(roleSetupVersion.roleId, roleIds)).orderBy(asc(roleSetupVersion.version)) : [];
  const links = roleIds.length ? await tx.select().from(shareLink).where(inArray(shareLink.roleId, roleIds)).orderBy(asc(shareLink.createdAt), asc(shareLink.id)) : [];
  const linkIds = links.map((l) => l.id);
  const viewers = linkIds.length
    ? await tx.select().from(shareLinkViewer).where(inArray(shareLinkViewer.shareLinkId, linkIds)).orderBy(asc(shareLinkViewer.firstSeenAt), asc(shareLinkViewer.id))
    : [];
  const holds = roleIds.length ? await tx.select().from(legalHold).where(inArray(legalHold.roleId, roleIds)).orderBy(asc(legalHold.placedAt), asc(legalHold.id)) : [];
  const templates = await tx.select().from(messageTemplate).orderBy(asc(messageTemplate.createdAt), asc(messageTemplate.id));
  const interviewSetups = await tx.select().from(interviewTemplate).orderBy(asc(interviewTemplate.createdAt), asc(interviewTemplate.id));
  const setupPeople = await tx.select().from(interviewTemplateInterviewer).orderBy(asc(interviewTemplateInterviewer.userId));
  const portalLinks = await tx.select().from(portalLink).orderBy(asc(portalLink.place), asc(portalLink.position), asc(portalLink.id));
  const [notice] = await tx.select().from(portalNotice);
  const [goodToKnow] = await tx.select().from(onboardingGoodToKnow);
  const users = await tx
    .select({ id: user.id, name: user.name, email: user.email, appRole: user.appRole, onboardingLevel: user.onboardingLevel, receiptsLevel: user.receiptsLevel, communicationsLevel: user.communicationsLevel, active: user.active, financeAccess: user.financeAccess, communicationsAccess: user.communicationsAccess, createdAt: user.createdAt, updatedAt: user.updatedAt })
    .from(user)
    .orderBy(asc(user.createdAt), asc(user.id));
  const people = await tx.select({ id: person.id }).from(person).orderBy(asc(person.createdAt), asc(person.id));
  const [{ applications }] = await tx.select({ applications: count() }).from(application);
  const [{ documents }] = await tx.select({ documents: count() }).from(document);

  // Every user is read, so every staff id the church records name is in this map.
  const staff = new Map(users.map((u) => [u.id, u.name]));
  const ser = (table: PgTable, row: Row, omit?: readonly string[]) => serialize(table, row, staff, omit);

  return {
    roles: roles.map((r) => ({
      ...ser(role, r),
      teamUserIds: team.filter((t) => t.roleId === r.id).map((t) => t.userId),
      setupVersions: versions.filter((v) => v.roleId === r.id).map((v) => ser(roleSetupVersion, v, ["roleId"])),
      shareLinks: links
        .filter((l) => l.roleId === r.id)
        .map((l) => ({
          ...ser(shareLink, l, ["roleId"]),
          viewers: viewers.filter((v) => v.shareLinkId === l.id).map((v) => ser(shareLinkViewer, v, ["shareLinkId"])),
        })),
      legalHolds: holds.filter((h) => h.roleId === r.id).map((h) => ser(legalHold, h, ["roleId", "personId"])),
    })),
    templates: templates.map((t) => ser(messageTemplate, t)),
    interviewTemplates: interviewSetups.map((t) => ({ ...ser(interviewTemplate, t), interviewerIds: setupPeople.filter((p) => p.templateId === t.id).map((p) => p.userId) })),
    portal: { links: portalLinks.map((l) => ser(portalLink, l)), notice: notice ? ser(portalNotice, notice, ["id"]) : null },
    goodToKnow: goodToKnow ? ser(onboardingGoodToKnow, goodToKnow, ["id"]) : null,
    users: users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString(), updatedAt: u.updatedAt.toISOString() })),
    personIds: people.map((p) => p.id),
    counts: {
      roleCount: roles.length,
      templateCount: templates.length,
      userCount: users.length,
      candidateCount: people.length,
      applicationCount: applications,
      documentCount: documents,
    },
  };
}

export function systemReadme(snapshot: SystemSnapshot, meta: ExportMeta): string {
  const c = snapshot.counts;
  return [
    "Whole-system export — hiring dashboard",
    "",
    "This ZIP holds every record of the hiring dashboard as it stood when it was exported:",
    "  roles.json       every role with its setup versions, share links (with the names",
    "                   viewers typed), role legal holds and each role's hiring team",
    "  templates.json   every message template, retired ones included",
    "  interview-templates.json  the saved interview setups",
    "  portal.json       the staff portal home: its links and pinned notice",
    "  good-to-know.json the questions and answers on every new hire's page",
    "  users.json       staff users: name, email, app role, active (no sign-in data)",
    "  candidates/<id>/ one folder per candidate, the same as a single candidate export:",
    "                   README.txt, record.json and documents/",
    "Dates are ISO 8601 in UTC. The access log is not included.",
    "",
    `Exported: ${meta.exportedAt.toISOString()}`,
    `Exported by: ${meta.exportedBy.name}`,
    `Roles: ${c.roleCount}  Templates: ${c.templateCount}  Users: ${c.userCount}`,
    `Candidates: ${c.candidateCount}  Applications: ${c.applicationCount}  Documents: ${c.documentCount}`,
    "",
    `Retention: the hiring dashboard keeps applicant records for ${RETENTION_PERIOD_LABEL} after the`,
    "role's decision, then purges them unless a legal hold covers them. This copy is outside",
    "the dashboard: it is not purged with the records. Keep it private, and delete old copies",
    "when the church no longer needs them.",
    "",
  ].join("\n");
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Reads one candidate when the ZIP reaches them; null when they no longer exist. */
export type ReadCandidate = (personId: string) => Promise<CandidateRecord | null>;

/** The whole ZIP: README, the church-level files, then each candidate's folder in turn. */
export async function* systemZipEntries(snapshot: SystemSnapshot, meta: ExportMeta, read: ReadCandidate, open: OpenStoredFile): AsyncGenerator<ZipInput> {
  yield { name: "README.txt", text: systemReadme(snapshot, meta) };
  yield { name: "roles.json", text: json(snapshot.roles) };
  yield { name: "templates.json", text: json(snapshot.templates) };
  yield { name: "interview-templates.json", text: json(snapshot.interviewTemplates) };
  yield { name: "portal.json", text: json(snapshot.portal) };
  yield { name: "good-to-know.json", text: json(snapshot.goodToKnow) };
  yield { name: "users.json", text: json(snapshot.users) };
  for (const personId of snapshot.personIds) {
    const record = await read(personId);
    if (!record) continue;
    yield* candidateZipEntries(record, meta, open, `candidates/${personId}/`);
  }
}

/** `hiring-dashboard-export-<YYYY-MM-DD>.zip` (UTC date). */
export function systemZipName(at: Date): string {
  return `hiring-dashboard-export-${at.toISOString().slice(0, 10)}.zip`;
}
