import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { person, user } from "@/src/core/schema";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { notArchivedSql } from "@/src/hiring/archive";
import { acceptsCandidates } from "@/src/hiring/model";
import * as s from "@/src/hiring/schema";
import { churchDate } from "@/src/core/church-date";
import { communicationJob } from "@/src/communications/schema";
import { planItemsAheadOf } from "@/src/communications/plan";
import { myTaskRowsTx } from "@/src/hiring/my-tasks";
import { can, type Permission } from "@/src/identity/permissions";
import { getActorStateTx } from "@/src/identity/users";
import type { Tx } from "@/src/platform/db";
import { listAccounts, listChartYears, type Account } from "@/src/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/src/receipts/chart-year";
import { handInTx, toHandIn } from "@/src/receipts/hand-in";
import { handInTotals, type HandInReceipt, type HandInTrip } from "@/src/receipts/hand-in-model";
import { formatCents, parseCents } from "@/src/receipts/money";
import { receipt, receiptFile, receiptSplit, receiptTrip } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import { leftTimeOff } from "@/src/time-off/queries";
import { withAccess, type Actor, type UserActor } from "./index";
import { canSee, roleScopeTx, type Viewer } from "./role-limit";

/**
 * What someone who has been deactivated leaves behind (story 19.9). Every read for it is here, so the offboarding
 * module can take it over later.
 * - Their receipts and trips not handed in are reached only while they are deactivated, checked in the same
 *   transaction, with the user row held so that a reactivation waits. An active person's are never opened.
 * - With finance access: the receipts themselves, and filling in what one is missing, from the person's page or from
 *   Finance. An admin without it: counts, and handing in what is ready.
 * - Nothing here runs as part of deactivating. Events hold ids, counts and field names, never amounts or names.
 */

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

/** Finance reaches this as finance; anyone else needs to be keeping people. */
const receiptsPermission = (actor: Actor | null): Permission => (actor?.kind === "user" && can(actor, "receipts.finance") ? "receipts.finance" : "user.manage");

const receiptsOpenTx = async (tx: Tx, actor: UserActor) => can(actor, "receipts.use");

/** The person, only if deactivated. The row is held until the transaction ends, so they stay so. */
async function departedTx(tx: Tx, userId: string) {
  const [row] = await tx.select({ id: user.id, name: user.name, active: user.active }).from(user).where(eq(user.id, userId)).for("share");
  return row && !row.active ? row : null;
}

const financeNow = async (tx: Tx, userId: string) => {
  const state = await getActorStateTx(tx, userId);
  return !!state && can(state, "receipts.finance");
};

// --- Receipts and trips not handed in --------------------------------------------

export type LeftFile = { id: string; kind: "image" | "pdf"; hasReadable: boolean; mediaType: string };
export type LeftReceipt = HandInReceipt & { files: LeftFile[] };

export type Left = {
  name: string;
  receipts: number;
  trips: number;
  /** Everything with an amount, ready or not. */
  totalCents: number;
  /** What one press hands in. */
  ready: { count: number; receipts: number; trips: number; totalCents: number };
  needs: { check: number; account: number; rate: number };
  /** Null without finance access. */
  detail: { receipts: LeftReceipt[]; trips: HandInTrip[]; accounts: Account[] } | null;
};

const readyOf = async (tx: Tx, ownerId: string) => {
  const all = await toHandIn(tx, ownerId);
  const receipts = all.receipts.filter((r) => !r.problem);
  const trips = all.trips.filter((t) => !t.problem);
  return { all, receipts, trips, totals: handInTotals(receipts, trips) };
};

export type LeftPerson = { id: string; name: string; receipts: number; trips: number; totalCents: number };

/** For Finance: everyone deactivated who left something not handed in, by name. Nothing is recorded when nobody did. */
export async function listLeftPeople(actor: Actor | null): Promise<LeftPerson[]> {
  const found = await withAccess<LeftPerson[] | null>(
    actor,
    { permission: "receipts.finance", action: "receipt.left_listed", record: { type: "user" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      const rows = await tx
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(
          and(
            eq(user.active, false),
            or(
              sql`exists (select 1 from ${receipt} where ${receipt.ownerId} = ${user.id} and ${receipt.state} = 'to_hand_in')`,
              sql`exists (select 1 from ${receiptTrip} where ${receiptTrip.ownerId} = ${user.id} and ${receiptTrip.state} = 'to_hand_in')`,
            ),
          ),
        )
        .orderBy(asc(user.name), asc(user.id))
        .for("share");
      const people: LeftPerson[] = [];
      for (const row of rows) {
        const all = await toHandIn(tx, row.id);
        people.push({ ...row, receipts: all.receipts.length, trips: all.trips.length, totalCents: handInTotals(all.receipts, all.trips).totalCents });
      }
      return people.length ? people : null;
    },
  );
  return found ?? [];
}

/** Null for someone active or unknown, or with Receipts closed to the reader. */
export async function getLeftReceipts(actor: Actor | null, userId: string): Promise<Left | null> {
  return withAccess<Left | null>(
    actor,
    {
      permission: receiptsPermission(actor),
      action: "receipt.left_viewed",
      record: { type: "user", id: userId },
      details: (r) => ({ count: r.receipts + r.trips, shown: r.detail ? "receipts" : "counts" }),
    },
    async (tx, a) => {
      if (!isId(userId) || !(await receiptsOpenTx(tx, a))) return null;
      const target = await departedTx(tx, userId);
      if (!target) return null;
      const { all, trips, totals } = await readyOf(tx, userId);
      let detail: Left["detail"] = null;
      if (await financeNow(tx, a.userId)) {
        const ids = all.receipts.map((r) => r.id);
        const rows = ids.length ? await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, ids)).orderBy(receiptFile.position, receiptFile.createdAt) : [];
        const accounts: Account[] = [];
        for (const { year } of await listChartYears(tx)) accounts.push(...(await listAccounts(tx, year)).filter((x) => !x.retired));
        detail = {
          receipts: all.receipts.map((r) => ({
            ...r,
            files: rows.filter((f) => f.receiptId === r.id).map((f) => ({ id: f.id, kind: f.kind, hasReadable: f.readableKey !== null, mediaType: f.mediaType })),
          })),
          trips: all.trips,
          accounts,
        };
      }
      return {
        name: target.name,
        receipts: all.receipts.length,
        trips: all.trips.length,
        totalCents: handInTotals(all.receipts, all.trips).totalCents,
        ready: { count: totals.count, receipts: totals.receipts, trips: totals.trips, totalCents: totals.totalCents },
        needs: {
          check: all.receipts.filter((r) => r.problem === "check").length,
          account: all.receipts.filter((r) => r.problem === "account").length,
          rate: all.trips.length - trips.length,
        },
        detail,
      };
    },
  );
}

const CLOSED = "Receipts isn't available.";
const BACK = "They have been reactivated, so these are theirs again. Reload the page.";
const CHANGED = "Something changed since this page loaded. Check the total and try again.";

const handInForSchema = z.object({ count: z.number().int().positive(), totalCents: z.number().int() });

/**
 * One ordinary hand-in in their name of everything that is ready, recording who pressed. `count` and `totalCents` are
 * what that person saw: anything else by now hands in nothing.
 */
export async function handInFor(actor: Actor | null, userId: string, input: unknown): Promise<ActionResult<{ handInId: string; count: number; totalCents: number }>> {
  type Done = ActionResult<{ handInId: string; count: number; totalCents: number }>;
  const parsed = handInForSchema.safeParse(input);
  if (!parsed.success || !isId(userId)) return fail("invalid", CHANGED);
  const done = await withAccess<Done | null>(
    actor,
    {
      permission: receiptsPermission(actor),
      action: "receipt_hand_in.made_for",
      allowedAction: (r) => (r.ok ? "receipt_hand_in.made_for" : "receipt_hand_in.made_for_refused"),
      record: { type: "receipt_hand_in", id: (r) => (r.ok ? r.data.handInId : null) },
      details: (r) => (r.ok ? { ownerId: userId, count: r.data.count } : { ownerId: userId, reason: r.error.code }),
    },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      if (!(await departedTx(tx, userId))) return fail("active", BACK);
      const { receipts, trips, totals } = await readyOf(tx, userId);
      if (totals.count !== parsed.data.count || totals.totalCents !== parsed.data.totalCents) return fail("changed", CHANGED);
      const result = await handInTx(tx, userId, { receiptIds: receipts.map((r) => r.id), tripIds: trips.map((t) => t.id), totalCents: totals.totalCents }, new Date(), { handedInBy: a.userId });
      return "refused" in result ? fail(result.refused, CHANGED) : ok(result);
    },
  );
  return done ?? fail("not_found", CLOSED);
}

const fillSchema = z.object({
  total: z.string().max(30).optional(),
  date: z.string().max(10).optional(),
  paidBy: z.enum(["own", "church_card"]).optional(),
  /** Empty: keep the accounts it is split across. */
  accountId: z.union([z.uuid(), z.literal("")]),
});
export type FillInput = z.infer<typeof fillSchema>;

const isDay = (d: string) => z.iso.date().safeParse(d).success && d >= "2000-01-01" && d <= "2100-12-31";

/**
 * Finance fills in what keeps a departed person's receipt from being handed in: its account, or, for one never
 * checked, its date, total, who paid and account. Nothing else about it, and nothing that is already ready.
 */
export async function fillLeftReceipt(actor: Actor | null, userId: string, receiptId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const gone = () => fail<{ id: string }>("not_found", "This receipt was not found. Reload the page.");
  const parsed = fillSchema.safeParse(input);
  if (!parsed.success || !isId(userId) || !isId(receiptId)) return gone();
  const v = parsed.data;
  type Done = ActionResult<{ id: string; changed: string[] }>;
  const done = await withAccess<Done | null>(
    actor,
    {
      permission: "receipts.finance",
      action: "receipt.filled_in",
      allowedAction: (r) => (r.ok ? "receipt.filled_in" : "receipt.filled_in_refused"),
      record: { type: "receipt", id: receiptId },
      details: (r) => (r.ok ? { ownerId: userId, changed: r.data.changed } : { ownerId: userId, reason: r.error.code }),
    },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      if (!(await departedTx(tx, userId))) return fail("active", BACK);
      const [row] = await tx.select().from(receipt).where(and(eq(receipt.id, receiptId), eq(receipt.ownerId, userId))).for("update");
      if (!row) return fail("not_found", "This receipt was not found. Reload the page.");
      if (row.state !== "to_hand_in") return fail("handed_in", "This receipt has been handed in, so it cannot change.");
      const splits = await tx.select().from(receiptSplit).where(eq(receiptSplit.receiptId, receiptId)).orderBy(asc(receiptSplit.position));
      const view = (await toHandIn(tx, userId)).receipts.find((r) => r.id === receiptId)!;
      if (!view.problem) return fail("ready", "Nothing is missing on this receipt.");

      const unchecked = view.problem === "check";
      const date = unchecked ? (v.date ?? row.date ?? "").trim() : row.date!;
      if (!isDay(date)) return fail("invalid", "Enter the date on the receipt.");
      const total = unchecked ? (v.total === undefined ? row.totalCents : parseCents(v.total)) : row.totalCents;
      if (total === null || Math.abs(total) > 100_000_000) return fail("invalid", "Enter the total, like 42.10.");
      const paidBy = unchecked ? (v.paidBy ?? row.paidBy) : row.paidBy;

      const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(date));
      const chart = year === null ? [] : await listAccounts(tx, year);
      let accounts = false;
      if (v.accountId) {
        if (!chart.some((c) => c.id === v.accountId && !c.retired)) return fail("invalid", `Choose an account from the ${year ?? ""} chart.`);
        accounts = splits.length !== 1 || splits[0]!.accountId !== v.accountId || splits[0]!.amountCents !== total;
        if (accounts) {
          await tx.delete(receiptSplit).where(eq(receiptSplit.receiptId, receiptId));
          await tx.insert(receiptSplit).values({ id: uuidv7(), receiptId, accountId: v.accountId, amountCents: total, position: 0 });
        }
      } else {
        // Keeping the split: every part needs an account, and the parts still make the total.
        const whole = splits.length > 0 && splits.every((p) => chart.some((c) => c.id === p.accountId));
        const sum = splits.reduce((n, p) => n + (p.amountCents ?? 0), 0);
        if (!whole) return fail("invalid", "Choose an account.");
        if (splits.length > 1 && sum !== total) return fail("invalid", `The split adds up to ${formatCents(sum)}. Choose one account for the whole total.`);
        if (splits.length === 1 && sum !== total) {
          await tx.update(receiptSplit).set({ amountCents: total }).where(eq(receiptSplit.id, splits[0]!.id));
          accounts = true;
        }
      }

      const changed = [date !== row.date && "date", total !== row.totalCents && "total", paidBy !== row.paidBy && "paidBy", accounts && "account", row.draft && "checked"].filter((c): c is string => !!c);
      await tx
        .update(receipt)
        .set({ date, totalCents: total, paidBy, draft: false, readingState: row.readingState === "pending" ? "skipped" : row.readingState, updatedAt: new Date() })
        .where(eq(receipt.id, receiptId));
      return ok({ id: receiptId, changed });
    },
  );
  if (!done) return fail("not_found", CLOSED);
  return done.ok ? ok({ id: receiptId }) : done;
}

/** A file of a departed person's receipt that is not handed in, for finance only. */
export async function findLeftFile(actor: Actor | null, fileId: string) {
  if (!isId(fileId)) return null;
  return withAccess(actor, { permission: "receipts.finance", action: "receipt_file.left_viewed", record: { type: "receipt_file", id: fileId } }, async (tx, a) => {
    if (!(await receiptsOpenTx(tx, a))) return null;
    const [row] = await tx
      .select({ file: receiptFile, ownerId: receipt.ownerId })
      .from(receiptFile)
      .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
      .where(and(eq(receiptFile.id, fileId), eq(receipt.state, "to_hand_in")));
    return row && (await departedTx(tx, row.ownerId)) ? row.file : null;
  });
}

// --- Committee links, interviews, the calendar ------------------------------------

export type Leaving = {
  links: { id: string; roleId: string; roleTitle: string; label: string }[];
  /** Active links on limited roles the reader can't see. */
  hiddenLinks: number;
  interviews: { id: string; roleId: string; applicationId: string; candidate: string; roleTitle: string; startsAt: Date | null }[];
  hiddenInterviews: number;
  calendar: boolean;
  /** Epic 24: their part in time off, and how many of their own requests wait. */
  timeOff: { job: "approver" | "backup" | null; waiting: number };
};

/** Active links on roles where they are on the hiring team, or that they made. */
export async function leftLinksTx(tx: Tx, viewer: Viewer, userId: string) {
  const rows = await tx
    .select({ id: s.shareLink.id, roleId: s.shareLink.roleId, label: s.shareLink.label, roleTitle: s.role.title, status: s.role.status })
    .from(s.shareLink)
    .innerJoin(s.role, eq(s.role.id, s.shareLink.roleId))
    .where(
      and(
        isNull(s.shareLink.revokedAt),
        or(
          eq(s.shareLink.createdBy, userId),
          eq(s.role.hiringLeadId, userId),
          sql`exists (select 1 from ${s.roleTeamMember} where ${s.roleTeamMember.roleId} = ${s.role.id} and ${s.roleTeamMember.userId} = ${userId})`,
        ),
      ),
    )
    .orderBy(asc(s.role.title), asc(s.shareLink.createdAt));
  const scope = await roleScopeTx(tx, viewer);
  const live = rows.filter((r) => acceptsCandidates(r.status));
  const links = live.filter((r) => canSee(scope, r.roleId)).map(({ id, roleId, roleTitle, label }) => ({ id, roleId, roleTitle, label }));
  return { links, hiddenLinks: live.length - links.length };
}

/** Upcoming interviews they are on: ahead, or still waiting for a time. */
export async function leftInterviewsTx(tx: Tx, viewer: Viewer, userId: string, now: Date) {
  const rows = await tx
    .select({
      id: s.interview.id,
      status: s.interview.status,
      startsAt: s.interview.startsAt,
      lengthMinutes: s.interview.lengthMinutes,
      applicationId: s.application.id,
      roleId: s.application.roleId,
      candidate: person.name,
      roleTitle: s.role.title,
    })
    .from(s.interview)
    .innerJoin(s.interviewInterviewer, eq(s.interviewInterviewer.interviewId, s.interview.id))
    .innerJoin(s.application, eq(s.application.id, s.interview.applicationId))
    .innerJoin(person, eq(person.id, s.application.personId))
    .innerJoin(s.role, eq(s.role.id, s.application.roleId))
    .where(and(eq(s.interviewInterviewer.userId, userId), ne(s.interview.status, "cancelled"), notArchivedSql))
    .orderBy(sql`${s.interview.startsAt} asc nulls last`, asc(s.interview.id));
  const ahead = rows.filter((r) => r.status !== "scheduled" || (r.startsAt !== null && r.startsAt.getTime() + r.lengthMinutes * 60_000 > now.getTime()));
  const scope = await roleScopeTx(tx, viewer);
  const interviews = ahead
    .filter((r) => canSee(scope, r.roleId, r.applicationId))
    .map((r) => ({ id: r.id, roleId: r.roleId, applicationId: r.applicationId, candidate: r.candidate, roleTitle: r.roleTitle, startsAt: r.status === "scheduled" ? r.startsAt : null }));
  return { interviews, hiddenInterviews: ahead.length - interviews.length };
}

/** Null for someone active or unknown. */
export async function getLeaving(actor: Actor | null, userId: string, now: Date = new Date()): Promise<Leaving | null> {
  return withAccess<Leaving | null>(
    actor,
    {
      permission: "user.manage",
      action: "user.leaving_viewed",
      record: { type: "user", id: userId },
      details: (r) => ({ links: r.links.length + r.hiddenLinks, interviews: r.interviews.length + r.hiddenInterviews }),
    },
    async (tx, a) => {
      if (!isId(userId) || !(await departedTx(tx, userId))) return null;
      const [calendar] = await tx.select({ id: s.calendarConnection.id }).from(s.calendarConnection).where(eq(s.calendarConnection.connectedBy, userId)).limit(1);
      return { ...(await leftLinksTx(tx, a, userId)), ...(await leftInterviewsTx(tx, a, userId, now)), calendar: !!calendar, timeOff: await leftTimeOff(tx, userId) };
    },
  );
}

// --- Turning a module off (story 19.22) ---------------------------------------------

export type InHands = Pick<Leaving, "links" | "hiddenLinks" | "interviews" | "hiddenInterviews" | "calendar"> & {
  onboardingTasks: number;
  /** Counts only: an active person's receipts are never opened here. */
  receipts: number;
  trips: number;
  designJobs: number;
  /** Ahead on the plan, with them as the person who has it. */
  planItems: number;
};

/** What someone still has in each module, to read before one is turned off. Nothing changes. Null for an unknown id. */
export async function getInHands(actor: Actor | null, userId: string, now: Date = new Date()): Promise<InHands | null> {
  return withAccess<InHands | null>(
    actor,
    { permission: "user.manage", action: "user.in_hands_viewed", record: { type: "user", id: userId } },
    async (tx, a) => {
      if (!isId(userId)) return null;
      const [known] = await tx.select({ id: user.id }).from(user).where(eq(user.id, userId));
      if (!known) return null;
      const [calendar] = await tx.select({ id: s.calendarConnection.id }).from(s.calendarConnection).where(eq(s.calendarConnection.connectedBy, userId)).limit(1);
      const all = await toHandIn(tx, userId);
      const today = churchDate(now);
      return {
        ...(await leftLinksTx(tx, a, userId)),
        ...(await leftInterviewsTx(tx, a, userId, now)),
        calendar: !!calendar,
        onboardingTasks: (await myTaskRowsTx(tx, userId, now)).filter((t) => t.state === "open").length,
        receipts: all.receipts.length,
        trips: all.trips.length,
        designJobs: await tx.$count(communicationJob, and(eq(communicationJob.ownerId, userId), isNull(communicationJob.doneOn))),
        planItems: await planItemsAheadOf(tx, userId, today),
      };
    },
  );
}
