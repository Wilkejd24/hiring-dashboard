// An offboarding as it is drawn: each step with its day, whose it is and whether it is done.

import { asc, eq, inArray } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { dueDay, groupOf, type GroupKey } from "@/data/offboarding/days";
import { offboardingTask } from "@/data/offboarding/run-schema";
import type { Offboarding } from "@/data/offboarding/runs";
import { possession } from "@/data/offboarding/schema";
import { stepParts } from "@/data/offboarding/step-kinds";
import { assigneeOf } from "@/data/offboarding/who";
import type { Tx } from "@/data/platform/db";
import { accessOffTx, leftListedTx, leftReceiptsTx, nothingListed, type LeftCounts, type LeftListed } from "./offboarding-left";
import type { Viewer } from "./role-limit";

export type TaskView = typeof offboardingTask.$inferSelect & {
  group: GroupKey;
  due: string;
  state: "open" | "done" | "skipped";
  assigneeId: string;
  assigneeName: string;
  doneByName: string | null;
  /** For a thing to collect: what the record says, or null when it isn't on record. */
  record: { has: boolean; note: string | null } | null;
};

export type RunView = {
  run: Offboarding;
  person: { id: string; name: string; active: boolean };
  runner: { id: string; name: string };
  emailToName: string | null;
  tasks: TaskView[];
  receipts: LeftCounts;
  listed: LeftListed;
  accessOff: { at: Date; by: string } | null;
  done: number;
  total: number;
  /** Every step done or "Not needed", or ended. */
  finished: boolean;
};

export type Names = Map<string, { name: string; active: boolean }>;

export const namesTx = async (tx: Tx): Promise<Names> => new Map((await tx.select({ id: user.id, name: user.name, active: user.active }).from(user)).map((u) => [u.id, u]));

/** `reader` decides which interviews and links are named. It does not decide who may see the offboarding. */
export async function viewRunTx(tx: Tx, reader: Viewer, run: Offboarding, names: Names, now: Date): Promise<RunView> {
  const person = names.get(run.personId)!;
  const active = new Set([...names].filter(([, u]) => u.active).map(([id]) => id));
  const rows = await tx.select().from(offboardingTask).where(eq(offboardingTask.offboardingId, run.id)).orderBy(asc(offboardingTask.position), asc(offboardingTask.id));
  const records = await tx.select().from(possession).where(inArray(possession.personId, [run.personId]));
  const receipts = await leftReceiptsTx(tx, run.personId);
  const listed = await leftListedTx(tx, reader, run.personId, now);
  const accessOff = person.active ? null : await accessOffTx(tx, run.personId);

  const itself = { portal_access: !person.active, receipts: receipts.receipts + receipts.trips === 0, leftovers: nothingListed(listed) };
  const tasks = rows
    .map((t): TaskView => {
      const assigneeId = assigneeOf(t, run, active);
      const auto = t.mark && t.mark in itself ? itself[t.mark as keyof typeof itself] : null;
      const record = records.find((r) => (t.possessionId ? r.id === t.possessionId : r.kind === t.takesBack));
      return {
        ...t,
        group: groupOf(t, run),
        due: dueDay(t, run),
        state: t.skippedAt ? "skipped" : (auto ?? t.doneAt !== null) ? "done" : "open",
        assigneeId,
        assigneeName: names.get(assigneeId)?.name ?? "",
        doneByName: t.doneBy ? (names.get(t.doneBy)?.name ?? null) : null,
        record: record ? { has: record.has, note: record.note } : null,
      };
    })
    .sort((a, b) => stepParts.indexOf(a.part) - stepParts.indexOf(b.part));
  const counted = tasks.filter((t) => t.state !== "skipped");
  const done = counted.filter((t) => t.state === "done").length;
  return {
    run,
    person: { id: run.personId, name: person.name, active: person.active },
    runner: { id: run.runnerId, name: names.get(run.runnerId)?.name ?? "" },
    emailToName: run.emailToId ? (names.get(run.emailToId)?.name ?? null) : null,
    tasks,
    receipts,
    listed,
    accessOff,
    done,
    total: counted.length,
    finished: run.endedAt !== null || done === counted.length,
  };
}

export const lateTasks = (view: RunView, today: string) => (view.finished ? [] : view.tasks.filter((t) => t.state === "open" && t.due < today));
