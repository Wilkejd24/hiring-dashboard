// Asking again for the same times, and changing them many times.

import { describe, expect, it } from "vitest";
import { pickTime, PICK_TOO_MANY } from "@/data/access/interview-pick";
import { interview, intakeAttempt } from "@/data/hiring/schema";
import { PICK_CHANGES_PER_INTERVIEW_PER_DAY } from "@/data/hiring/intake-rate-limits";
import { getDb } from "@/data/platform/db";
import { clearEmails } from "./helpers";
import { ctx, emails, events, firstOf, flush, offer, setUpFile, startIn, tokenFor2, world } from "./interview-pick-setup";

setUpFile();

async function requested() {
  const { hm, sam } = await world({ connected: false });
  const [a, b] = [startIn(3), startIn(4)];
  const { interviewId } = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots: [a.toISOString(), b.toISOString()] });
  const token = await tokenFor2();
  const ask = async (first: Date, backup: Date, now?: Date) => {
    const answer = await pickTime(token, interviewId, first, { ...ctx, now }, backup);
    await flush();
    return answer;
  };
  expect((await ask(a, b)).status).toBe(200);
  await clearEmails();
  return { a, b, ask };
}

describe("asking for interview times again", () => {
  it("the same times succeed, write nothing and email nobody, even once they have passed", async () => {
    const { a, b, ask } = await requested();
    const before = await firstOf();
    expect(await ask(a, b)).toEqual({ status: 200, body: { ok: true, startsAt: a.toISOString() } });
    expect((await ask(a, b, new Date(b.getTime() + 60_000))).status).toBe(200);
    expect(await firstOf()).toEqual(before);
    expect(await emails()).toEqual([]);
    expect(await events("interview.time_requested")).toHaveLength(1);
    expect(await getDb().select().from(intakeAttempt)).toEqual([]);
  });

  it("a change works, up to the limit for the day; then it is refused, and works again later", async () => {
    const { a, b, ask } = await requested();
    for (let i = 0; i < PICK_CHANGES_PER_INTERVIEW_PER_DAY; i++) {
      expect((await (i % 2 ? ask(a, b) : ask(b, a))).status).toBe(200);
    }
    expect(await emails()).not.toEqual([]);
    await clearEmails();
    // The last change left (a, b) asked for.
    expect(await ask(b, a)).toEqual({ status: 409, body: { ok: false, error: { code: "too_many", message: PICK_TOO_MANY } } });
    expect((await getDb().select().from(interview))[0].requestedStartsAt).toEqual(a);
    expect(await emails()).toEqual([]);
    expect((await events("interview.pick_refused")).map((e) => e.details.rule)).toEqual(["too_many"]);
    expect((await ask(a, b)).status).toBe(200);
    expect((await ask(b, a, new Date(Date.now() + 25 * 60 * 60 * 1000))).status).toBe(200);
  });
});
