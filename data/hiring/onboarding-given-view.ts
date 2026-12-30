// Story 26.10: reads "What we gave" for a new hire's page. Checks no permission.

import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { person, user } from "@/data/core/schema";
import { possession } from "@/data/offboarding/schema";
import type { Tx } from "@/data/platform/db";
import { addedLinesTx, type AddedLine } from "./onboarding-given";
import { givesRank, PORTAL, type Gives } from "./onboarding-gives";
import * as schema from "./schema";

export type GivenRow = {
  taskId: string;
  kind: Gives;
  done: boolean;
  /** They had it and no longer do, by the account's record. */
  gone: boolean;
  note: string | null;
  /** The church day it was given. */
  givenOn: string | null;
  /** Who gave it, or who is to. Null for the portal line that ticked itself. */
  byName: string | null;
  assigneeUserId: string | null;
};

export type Account = { id: string; name: string; email: string };

export type GivenView = {
  rows: GivenRow[];
  added: AddedLine[];
  /** The account named as theirs. */
  account: Account | null;
  /** For a Portal admin: who it could be, and the one with the new hire's email address. */
  choices: { accounts: Account[]; sameEmailId: string | null } | null;
  today: string;
  /** Ticks can change: the onboarding is under way. */
  active: boolean;
};

export async function onboardingIdTx(tx: Tx, applicationId: string): Promise<string | null> {
  const [ob] = await tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId));
  return ob?.id ?? null;
}

export async function givenViewTx(tx: Tx, applicationId: string, mayName: boolean): Promise<GivenView | null> {
  const [ob] = await tx
    .select({ id: schema.onboarding.id, status: schema.onboarding.status, staffUserId: schema.onboarding.staffUserId, email: person.email })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.onboarding.applicationId, applicationId));
  if (!ob) return null;
  const tasks = await tx
    .select()
    .from(schema.onboardingTask)
    .where(and(eq(schema.onboardingTask.onboardingId, ob.id), isNotNull(schema.onboardingTask.gives), ne(schema.onboardingTask.state, "skipped")))
    .orderBy(asc(schema.onboardingTask.position));
  const people = await tx.select({ id: user.id, name: user.name, email: user.email, active: user.active }).from(user).orderBy(asc(user.name), asc(user.email));
  const names = new Map(people.map((p) => [p.id, p.name]));
  const lines = ob.staffUserId ? await tx.select().from(possession).where(and(eq(possession.personId, ob.staffUserId), ne(possession.kind, "other"))) : [];
  const rows = tasks
    .map((t): GivenRow => {
      const kind = t.gives!;
      const done = t.state === "done";
      const line = done ? lines.find((l) => l.kind === kind) : undefined;
      const doer = done ? (line?.updatedBy ?? t.doneBy) : t.assigneeUserId;
      return {
        taskId: t.id,
        kind,
        done,
        gone: line ? !line.has : false,
        note: done ? (line ? line.note : t.givenNote) : null,
        givenOn: done ? (line?.givenOn ?? churchDate(t.doneAt!)) : null,
        byName: kind === PORTAL && done && !t.doneBy ? null : doer ? (names.get(doer) ?? null) : !done && t.assigneeKind === "hiring_manager" ? "Hiring manager" : null,
        assigneeUserId: t.assigneeKind === "user" ? t.assigneeUserId : null,
      };
    })
    .sort((a, b) => givesRank(a.kind) - givesRank(b.kind));
  const account = people.find((p) => p.id === ob.staffUserId);
  const active = people.filter((p) => p.active).map(({ id, name, email }) => ({ id, name, email }));
  const email = ob.email?.toLowerCase();
  return {
    rows,
    added: await addedLinesTx(tx, ob.id),
    account: account ? { id: account.id, name: account.name, email: account.email } : null,
    choices: mayName ? { accounts: active, sameEmailId: (email && active.find((p) => p.email.toLowerCase() === email)?.id) || null } : null,
    today: churchDate(new Date()),
    active: ob.status === "active",
  };
}
