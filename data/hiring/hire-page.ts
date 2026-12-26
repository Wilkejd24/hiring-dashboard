import { and, eq, inArray } from "drizzle-orm";
import * as z from "zod";
import { person, user } from "@/data/core/schema";
import { buildPublishIcs } from "@/data/comms/ics-publish";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { ANSWER_MAX, GOOD_TO_KNOW_MAX, QUESTION_MAX, type GoodToKnowItem } from "./hire-page-model";
import { quickWordCardTx, type QuickWordCard } from "./quick-word";
import * as schema from "./schema";
import { wallToUtc } from "./slots";
import { addDays } from "./start-date";
import { firstNameOf } from "@/data/core/first-name";

/**
 * The new hire's page (Epic 8 story 8.5, story 20.1). Each operation takes an open transaction and checks no
 * permission: the new hire reaches it behind the applicant cookie, staff through `data/access` with
 * `onboarding.manage`. Logistics only (INV-8): never a staff task, a note on the candidate, a hiring step, or more
 * of a staff member than the name and email of the people chosen for this hire.
 */

/** Someone the new hire will meet. `roles` says what they are to the hire; one person chosen twice is listed once. */
export type HirePerson = { name: string; email: string; roles: ("contact" | "buddy" | "supervisor")[] };

export type WelcomeView = {
  roleTitle: string;
  firstName: string;
  startDate: string;
  /** `HH:MM`, 24-hour, church time. */
  arrivalTime: string | null;
  place: string | null;
  bring: string | null;
  schedule: { time: string; title: string }[];
  /** The personal note and the name of the staff member it is from. */
  note: { text: string; fromName: string } | null;
  people: HirePerson[];
  goodToKnow: GoodToKnowItem[];
  /** "A quick word" (story 20.4): today's question and their own saved answer. */
  quickWord: QuickWordCard;
  onboardingId: string;
};

/**
 * The welcome view of one application, or null when it isn't Hired with an onboarding that isn't cancelled (the
 * server decides, from this alone). It opens to the new hire only once staff have sent the welcome (a link the
 * person already holds shows the applicant page until then); `beforeSent` is for the staff preview.
 */
export async function welcomeViewTx(tx: Tx, applicationId: string, options: { beforeSent?: boolean; now?: Date } = {}): Promise<WelcomeView | null> {
  const [row] = await tx
    .select({
      roleTitle: schema.role.title,
      personName: person.name,
      outcome: schema.application.outcome,
      onboardingId: schema.onboarding.id,
      status: schema.onboarding.status,
      startDate: schema.onboarding.startDate,
      arrivalTime: schema.onboarding.arrivalTime,
      place: schema.onboarding.place,
      bring: schema.onboarding.bring,
      schedule: schema.onboarding.schedule,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      note: schema.onboarding.note,
      noteFromUserId: schema.onboarding.noteFromUserId,
      contactUserId: schema.onboarding.contactUserId,
      buddyUserId: schema.onboarding.buddyUserId,
      supervisorUserId: schema.onboarding.supervisorUserId,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .innerJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(eq(schema.application.id, applicationId));
  if (!row || row.outcome !== "hired" || row.status === "cancelled" || (!row.welcomeSentAt && !options.beforeSent)) return null;

  // Only people who are still active: someone who has left is dropped, with their note.
  const ids = [row.noteFromUserId, row.contactUserId, row.buddyUserId, row.supervisorUserId].filter((id): id is string => id !== null);
  const staff = new Map(
    ids.length
      ? (await tx.select({ id: user.id, name: user.name, email: user.email }).from(user).where(and(inArray(user.id, ids), eq(user.active, true)))).map((u) => [u.id, u] as const)
      : [],
  );
  const people = new Map<string, HirePerson>();
  for (const [role, id] of [["contact", row.contactUserId], ["buddy", row.buddyUserId], ["supervisor", row.supervisorUserId]] as const) {
    const found = id ? staff.get(id) : undefined;
    if (!found) continue;
    const listed = people.get(found.id);
    if (listed) listed.roles.push(role);
    else people.set(found.id, { name: found.name, email: found.email, roles: [role] });
  }
  const from = row.noteFromUserId ? staff.get(row.noteFromUserId) : undefined;

  return {
    roleTitle: row.roleTitle,
    firstName: firstNameOf(row.personName),
    startDate: row.startDate,
    arrivalTime: row.arrivalTime ? row.arrivalTime.slice(0, 5) : null,
    place: row.place,
    bring: row.bring,
    schedule: row.schedule,
    note: row.note && from ? { text: row.note, fromName: from.name } : null,
    people: [...people.values()],
    goodToKnow: (await goodToKnowTx(tx)).items,
    quickWord: await quickWordCardTx(tx, { id: row.onboardingId, startDate: row.startDate }, options.now ?? new Date()),
    onboardingId: row.onboardingId,
  };
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * "Add to my calendar": the first day as an `.ics` file, holding the time, the place and the title only. It starts at
 * the arrival time (else the first schedule item) and ends at the last item, or an hour later. With no time at all it
 * is an all-day event.
 */
export function firstDayIcs(view: WelcomeView, now: Date): string {
  const first = view.arrivalTime ?? view.schedule[0]?.time ?? null;
  const last = view.schedule.at(-1)?.time ?? null;
  const start = first ? wallToUtc(view.startDate, minutesOf(first)) : null;
  const later = first && last && minutesOf(last) > minutesOf(first) ? wallToUtc(view.startDate, minutesOf(last)) : null;
  return buildPublishIcs({
    uid: `first-day-${view.onboardingId}@onboarding.invalid`,
    // A later download of a moved day replaces the earlier one.
    sequence: Math.floor(now.getTime() / 1000),
    stamp: now,
    ...(start ? { start, end: later ?? new Date(start.getTime() + 60 * 60_000) } : { allDay: { from: view.startDate, until: addDays(view.startDate, 1) } }),
    summary: "First day at Christ Community Church",
    location: view.place,
  });
}

/** What the staff preview shows beside the page: the role (for the way back) and whether the welcome was sent. */
export async function previewContextTx(tx: Tx, applicationId: string): Promise<{ roleId: string; sent: boolean } | null> {
  const [row] = await tx
    .select({ roleId: schema.application.roleId, welcomeSentAt: schema.onboarding.welcomeSentAt })
    .from(schema.application)
    .innerJoin(schema.onboarding, eq(schema.onboarding.applicationId, schema.application.id))
    .where(eq(schema.application.id, applicationId));
  return row ? { roleId: row.roleId, sent: row.welcomeSentAt !== null } : null;
}

// Good to know ---------------------------------------------------------------------------------------------------------

export const GOOD_TO_KNOW_CHANGED = "Someone else changed Good to know while you were editing. Reload the page, then make your change again.";

const text = (max: number, what: string) =>
  z
    .string({ error: `Enter the ${what}.` })
    .trim()
    .min(1, { error: `Enter the ${what}.` })
    .max(max, { error: `Keep the ${what} to ${max} characters or fewer.` });

export const goodToKnowSchema = z.object({
  items: z
    .array(z.object({ question: text(QUESTION_MAX, "question").refine((v) => !/[\r\n]/.test(v), { error: "Keep the question on one line." }), answer: text(ANSWER_MAX, "answer") }))
    .max(GOOD_TO_KNOW_MAX, { error: `Add at most ${GOOD_TO_KNOW_MAX} questions.` }),
  /** When the list being edited was last saved; null when it never was. */
  updatedAt: z.string().nullable(),
});
export type GoodToKnowInput = z.output<typeof goodToKnowSchema>;

export type GoodToKnow = { items: GoodToKnowItem[]; updatedAt: string | null };

export async function goodToKnowTx(tx: Tx): Promise<GoodToKnow> {
  const [row] = await tx.select().from(schema.onboardingGoodToKnow);
  return row ? { items: row.items, updatedAt: row.updatedAt.toISOString() } : { items: [], updatedAt: null };
}

export async function saveGoodToKnowTx(tx: Tx, userId: string, input: GoodToKnowInput, now: Date = new Date()): Promise<{ itemCount: number }> {
  const table = schema.onboardingGoodToKnow;
  const [current] = await tx.select({ updatedAt: table.updatedAt }).from(table).for("update");
  if ((current?.updatedAt.toISOString() ?? null) !== input.updatedAt) throw new HiringInputError("good_to_know_changed", GOOD_TO_KNOW_CHANGED);
  const values = { items: input.items, updatedBy: userId, updatedAt: now };
  if (current) await tx.update(table).set(values).where(eq(table.id, 1));
  else await tx.insert(table).values({ id: 1, ...values });
  return { itemCount: input.items.length };
}
