import { and, asc, eq, inArray, min, ne } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { notArchivedSql } from "./archive";
import type { ApplicationOutcome, HistoryKind } from "./model";
import * as schema from "./schema";

/**
 * Story 16.10: the reports page. Counts and averages only; no candidate name or
 * id leaves this file. Purged records are gone, so the numbers cover only what
 * is still on file. Callers check permission (`data/access/reports.ts`).
 */

const day = z.preprocess((v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null), z.string().nullable());

/** Unreadable values mean "no limit": the filters come from the address. */
export const reportFilterSchema = z.object({
  roleId: z.preprocess((v) => (z.uuid().safeParse(v).success ? v : null), z.string().nullable()),
  from: day,
  to: day,
});
export type ReportFilter = z.infer<typeof reportFilterSchema>;

export const NO_SOURCE = "Not recorded";

export type FilledRole = { roleId: string; title: string; openedOn: string; filledOn: string; days: number };
export type SourceRow = { source: string; applicants: number; interviewed: number; hired: number };
export type StageRow = {
  name: string;
  /** Candidates who were ever in this stage. */
  reached: number;
  /** Mean days of the stays that have ended; null when none has. */
  averageDays: number | null;
  /** Candidates in it now, not counted in the average. */
  still: number;
};

export type Report = {
  roles: { id: string; title: string }[];
  candidates: number;
  /** The day the oldest record still on file was added (any role the viewer sees). */
  earliest: string | null;
  filled: FilledRole[];
  sources: SourceRow[];
  stages: StageRow[];
};

export type StageEvent = { kind: HistoryKind; stageId: string | null; at: Date };
export type Stay = { stageId: string; from: Date; to: Date | null };

const ENTRIES: readonly HistoryKind[] = ["added", "imported", "applied", "stage_changed"];
const ENDS: readonly HistoryKind[] = ["declined", "withdrew", "hired"];

/** Pure: one application's history (oldest first) as its stays in stages. An ended application is in no stage until reopened. */
export function staysOf(events: StageEvent[]): Stay[] {
  const stays: Stay[] = [];
  let open: Stay | null = null;
  let last: string | null = null;
  for (const e of events) {
    const entering: string | null = ENTRIES.includes(e.kind) ? e.stageId : e.kind === "reopened" ? last : null;
    if (!entering && !ENDS.includes(e.kind)) continue;
    if (open) {
      open.to = e.at;
      open = null;
    }
    if (entering) {
      open = { stageId: entering, from: e.at, to: null };
      stays.push(open);
      last = entering;
    }
  }
  return stays;
}

const DAY = 86_400_000;
const within = (date: string, f: ReportFilter) => (!f.from || date >= f.from) && (!f.to || date <= f.to);

/** `sees` leaves out roles the viewer may not see. */
export async function reportTx(tx: Tx, filter: ReportFilter, sees: (roleId: string) => boolean): Promise<Report> {
  const allRoles = await tx
    .select({ id: schema.role.id, title: schema.role.title, status: schema.role.status, closedAt: schema.role.closedAt })
    .from(schema.role)
    .orderBy(asc(schema.role.title), asc(schema.role.id));
  const visible = allRoles.filter((r) => sees(r.id));
  const roleId = visible.some((r) => r.id === filter.roleId) ? filter.roleId : null;
  const chosen = roleId ? visible.filter((r) => r.id === roleId) : visible;
  const chosenIds = chosen.map((r) => r.id);
  const empty = { roles: visible.map(({ id, title }) => ({ id, title })), candidates: 0, earliest: null, filled: [], sources: [], stages: [] };
  if (chosenIds.length === 0) return empty;

  const versions = await tx
    .select({
      roleId: schema.roleSetupVersion.roleId,
      version: schema.roleSetupVersion.version,
      definition: schema.roleSetupVersion.definition,
      lockedAt: schema.roleSetupVersion.lockedAt,
    })
    .from(schema.roleSetupVersion)
    .where(inArray(schema.roleSetupVersion.roleId, chosenIds))
    .orderBy(asc(schema.roleSetupVersion.version));

  const filled: FilledRole[] = [];
  for (const r of chosen) {
    // Version 1 is locked when the role first opens.
    const opened = versions.find((v) => v.roleId === r.id && v.version === 1)?.lockedAt;
    if (r.status !== "filled" || !r.closedAt || !opened) continue;
    const filledOn = churchDate(r.closedAt);
    if (!within(filledOn, filter)) continue;
    const openedOn = churchDate(opened);
    filled.push({ roleId: r.id, title: r.title, openedOn, filledOn, days: Math.round((Date.parse(filledOn) - Date.parse(openedOn)) / DAY) });
  }
  filled.sort((a, b) => b.filledOn.localeCompare(a.filledOn));

  const [{ first }] = await tx
    .select({ first: min(schema.application.createdAt) })
    .from(schema.application)
    .where(and(inArray(schema.application.roleId, visible.map((r) => r.id)), notArchivedSql));

  const applications = (
    await tx
      .select({
        id: schema.application.id,
        source: schema.application.source,
        outcome: schema.application.outcome,
        createdAt: schema.application.createdAt,
      })
      .from(schema.application)
      .where(and(inArray(schema.application.roleId, chosenIds), notArchivedSql))
      // A source typed two ways shows as it was first recorded.
      .orderBy(asc(schema.application.createdAt), asc(schema.application.id))
  ).filter((a) => within(churchDate(a.createdAt), filter));
  const ids = applications.map((a) => a.id);
  const report: Report = { ...empty, candidates: ids.length, earliest: first ? churchDate(first) : null, filled };
  if (ids.length === 0) return report;

  const interviewed = new Set(
    (
      await tx
        .selectDistinct({ id: schema.interview.applicationId })
        .from(schema.interview)
        .where(and(inArray(schema.interview.applicationId, ids), eq(schema.interview.status, "scheduled")))
    ).map((r) => r.id),
  );
  report.sources = sourceRows(applications, interviewed);

  const history = await tx
    .select({
      applicationId: schema.applicationHistory.applicationId,
      kind: schema.applicationHistory.kind,
      toValue: schema.applicationHistory.toValue,
      at: schema.applicationHistory.occurredAt,
    })
    .from(schema.applicationHistory)
    .where(and(inArray(schema.applicationHistory.applicationId, ids), ne(schema.applicationHistory.kind, "rating_changed")))
    .orderBy(asc(schema.applicationHistory.occurredAt), asc(schema.applicationHistory.id));
  const events = new Map<string, StageEvent[]>();
  for (const h of history) {
    const list = events.get(h.applicationId) ?? [];
    list.push({ kind: h.kind, stageId: h.toValue, at: h.at });
    events.set(h.applicationId, list);
  }

  // A stage keeps its id across a role's setup versions; the newest name and place win.
  const stageInfo = new Map<string, { name: string; place: number }>();
  for (const v of versions) v.definition.stages.forEach((s, place) => stageInfo.set(s.id, { name: s.name, place }));
  report.stages = stageRows(ids.map((id) => ({ id, stays: staysOf(events.get(id) ?? []) })), stageInfo);
  return report;
}

export function sourceRows(applications: { id: string; source: string | null; outcome: ApplicationOutcome | null }[], interviewed: Set<string>): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  for (const a of applications) {
    const source = a.source?.trim() || NO_SOURCE;
    const key = source.toLowerCase();
    const row = rows.get(key) ?? { source, applicants: 0, interviewed: 0, hired: 0 };
    row.applicants++;
    if (interviewed.has(a.id)) row.interviewed++;
    if (a.outcome === "hired") row.hired++;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.applicants - a.applicants || a.source.localeCompare(b.source));
}

/** Stages are grouped by name, so the same stage in two roles is one row; ordered by where they sit in their pipelines. */
export function stageRows(applications: { id: string; stays: Stay[] }[], info: Map<string, { name: string; place: number }>): StageRow[] {
  type Group = { name: string; places: number[]; reached: Set<string>; still: Set<string>; spent: Map<string, number> };
  const groups = new Map<string, Group>();
  for (const a of applications) {
    for (const stay of a.stays) {
      const stage = info.get(stay.stageId);
      if (!stage) continue;
      const key = stage.name.toLowerCase();
      const g: Group = groups.get(key) ?? { name: stage.name, places: [], reached: new Set(), still: new Set(), spent: new Map() };
      if (!g.reached.has(a.id)) g.places.push(stage.place);
      g.reached.add(a.id);
      // Time in a stage entered twice is added up per candidate.
      if (stay.to) g.spent.set(a.id, (g.spent.get(a.id) ?? 0) + (stay.to.getTime() - stay.from.getTime()));
      else g.still.add(a.id);
      groups.set(key, g);
    }
  }
  const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
  return [...groups.values()]
    .sort((a, b) => mean(a.places) - mean(b.places) || a.name.localeCompare(b.name))
    .map((g) => {
      const finished = [...g.spent].filter(([id]) => !g.still.has(id)).map(([, ms]) => ms);
      return { name: g.name, reached: g.reached.size, still: g.still.size, averageDays: finished.length ? Math.round((mean(finished) / DAY) * 10) / 10 : null };
    });
}
