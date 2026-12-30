// The takeover and email steps can be edited or removed in Settings; an offboarding works without either.

import { beforeEach, describe, expect, it } from "vitest";
import { detailsOf, lineOf } from "@/app/(staff)/onboarding/leaving/[id]/words";
import { getOffboarding } from "@/data/access/offboarding";
import { setOffboardingEmailTo, setOffboardingTick } from "@/data/access/offboarding-change";
import { listOffboardingSteps, removeOffboardingStep, updateOffboardingStep } from "@/data/access/offboarding-steps";
import { resetDatabase } from "./helpers";
import { NOW, people, start, type People } from "./offboarding-people";

beforeEach(resetDatabase);

const step = async (p: People, mark: string) => (await listOffboardingSteps(p.admin)).find((s) => s.mark === mark)!;

/** The email step on a started offboarding, with the office chosen to get the new mail. */
async function emailStep(p: People) {
  const runId = await start(p);
  expect((await setOffboardingEmailTo(p.admin, runId, p.ids.office)).ok).toBe(true);
  const read = async () => (await getOffboarding(p.admin, runId, NOW))!;
  return { runId, read };
}

describe("without the takeover or the email step", () => {
  it("still names who gets the email when there is no takeover step", async () => {
    const p = await people();
    expect((await removeOffboardingStep(p.admin, (await step(p, "takeover")).id)).ok).toBe(true);
    const { runId, read } = await emailStep(p);
    let view = await read();
    const email = view.tasks.find((t) => t.mark === "email")!;
    expect(detailsOf(email, view)).toContain("Send new mail to Kelly Office");

    expect((await setOffboardingTick(p.admin, runId, email.id, true)).ok).toBe(true);
    view = await read();
    expect(lineOf(view.tasks.find((t) => t.mark === "email")!, view, p.ids.admin)).toContain("Email goes to Kelly Office");
  });

  it("names them under reworded details too", async () => {
    const p = await people();
    const email = await step(p, "email");
    expect((await updateOffboardingStep(p.admin, email.id, { title: email.title, details: "Forward it.", who: email.who, whoUserId: null, takesBack: email.takesBack })).ok).toBe(true);
    const view = await (await emailStep(p)).read();
    expect(detailsOf(view.tasks.find((t) => t.mark === "email")!, view)).toBe("Forward it.\nNew mail goes to Kelly Office.");
  });

  it("keeps the choice on the takeover step when there is no email step", async () => {
    const p = await people();
    expect((await removeOffboardingStep(p.admin, (await step(p, "email")).id)).ok).toBe(true);
    const { runId, read } = await emailStep(p);
    let view = await read();
    expect(view.emailToName).toBe("Kelly Office");
    const takeover = view.tasks.find((t) => t.mark === "takeover")!;
    expect((await setOffboardingTick(p.admin, runId, takeover.id, true)).ok).toBe(true);
    view = await read();
    expect(lineOf(view.tasks.find((t) => t.mark === "takeover")!, view, p.ids.admin)).toContain("Email goes to Kelly Office");
  });
});
