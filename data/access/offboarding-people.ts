// Who is named on an offboarding's page: who sees all of it, who else has a step, and who can be chosen.

import { eq } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { listJobsTx } from "@/data/offboarding/jobs";
import { JOB_TITLES } from "@/data/offboarding/step-kinds";
import { jobWords } from "@/data/offboarding/who";
import type { Tx } from "@/data/platform/db";
import type { RunView } from "./offboarding-view";

export type Named = { id: string; name: string; job: string };
export type RunPeople = { seers: Named[]; others: Named[]; staff: { id: string; name: string }[] };

export async function runPeopleTx(tx: Tx, view: RunView): Promise<RunPeople> {
  const users = await tx.select({ id: user.id, name: user.name, appRole: user.appRole }).from(user).where(eq(user.active, true)).orderBy(user.name);
  const staff = users.filter((u) => u.id !== view.person.id).map(({ id, name }) => ({ id, name }));
  const held = await listJobsTx(tx);
  const jobOf = (id: string) => held.filter((j) => j.userId === id).map((j) => JOB_TITLES[j.job]);
  const seers = users
    .filter((u) => u.id !== view.person.id && (u.appRole === "admin" || u.id === view.runner.id))
    .map((u) => ({ id: u.id, name: u.name, job: [...(u.id === view.runner.id ? ["Runs it"] : []), ...(u.appRole === "admin" ? ["Portal admin"] : [])].join(", ") }));
  const seen = new Set(seers.map((s) => s.id));
  const others = users
    .filter((u) => u.id !== view.person.id && !seen.has(u.id))
    .flatMap((u) => {
      const theirs = view.tasks.filter((t) => t.assigneeId === u.id && t.state !== "skipped");
      return theirs.length ? [{ id: u.id, name: u.name, job: jobWords(theirs.map((t) => t.who)) || jobOf(u.id).join(", ") }] : [];
    });
  return { seers, others, staff };
}
