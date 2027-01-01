// Every place that reads form answers, for an application that came with video links.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { getApplicantPage } from "@/data/access/applicant-page";
import { getApplication } from "@/data/access/candidates";
import { getComparison } from "@/data/access/compare";
import { addToOtherRole } from "@/data/access/other-role";
import { getReviewCandidate, getReviewList } from "@/data/access/review";
import { createShareLink } from "@/data/access/share-links";
import { saveRoleTeam } from "@/data/access/role-team";
import { answerField } from "@/data/hiring/answer-fields";
import { draftInputTx } from "@/data/hiring/writeup-draft";
import { videoSite } from "@/data/hiring/video-link";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { candidateRecordTx } from "@/data/records/candidate-export";
import { addCandidateOk, openRole } from "./helpers";
import { named } from "./review-setup";
import { ENUMS, sendAndOpen, setup, suiteHooks, video } from "./steps-setup";
import { videoQuestion, videoRows } from "./video-setup";

const LINK = "https://example.org/watch/heron";
const NOTE = "Sunday sermon ibis";
const MARKS = [LINK, NOTE];
const KEPT = { videos: [{ url: LINK, note: NOTE }], answer: `${NOTE}: ${LINK}` };

suiteHooks();
// The limited role's refusal is recorded with these fixed words.
for (const word of ["limited_role", "candidate.view"]) ENUMS.add(word);

async function applied() {
  const question = videoQuestion();
  const step = video();
  const world = await setup({ steps: [step], form: [question], answers: videoRows(question, [[LINK, NOTE]]) });
  return { ...world, question, step };
}

const has = (value: unknown) => MARKS.some((m) => JSON.stringify(value).includes(m));

describe("video links, wherever form answers are read", () => {
  it("the candidate page and Review get the links, and Compare lines them up", async () => {
    const { hm, role, applicationId } = await applied();
    expect((await getApplication(hm, applicationId))!.formAnswers).toMatchObject([KEPT]);
    const other = await addCandidateOk(hm, role.id, { name: "Bea Chen", email: "bea@example.org" });
    const found = (await getComparison(hm, role.id, [applicationId, other]))!;
    expect(found.questions).toMatchObject([{ answers: [KEPT.answer, null], videos: [KEPT.videos, null] }]);
  });

  it("goes with the answers into the export and into another role", async () => {
    const { hm, applicationId } = await applied();
    const [app] = await getDb().select().from(application).where(eq(application.id, applicationId));
    const record = await getDb().transaction((tx) => candidateRecordTx(tx, app.personId, { withOnboarding: false }));
    expect(record!.data).toMatchObject({ applications: [{ formAnswers: { content: [KEPT] } }] });

    const youth = await openRole(hm, "Second Role");
    const added = await addToOtherRole(hm, applicationId, { roleId: youth.id, reason: "Better fit", files: false, answers: true, notes: false, endOriginal: false });
    if (!added.ok) throw new Error(added.error.message);
    expect((await getApplication(hm, added.data.applicationId))!.formAnswers).toMatchObject([KEPT]);
  });

  it("never reaches the applicant's own page or an AI draft", async () => {
    const { hm, applicationId, step } = await applied();
    const page = await getApplicantPage(await sendAndOpen(hm, applicationId, step.id), { ip: null });
    expect(page.state).toBe("ok");
    expect(has(page)).toBe(false);

    const draft = await getDb().transaction((tx) => draftInputTx(tx, applicationId));
    expect(draft).toBeTruthy();
    expect(has(draft)).toBe(false);
  });

  it("shows a share link's reviewer the videos of a picked candidate, and no answer in words", async () => {
    const question = videoQuestion();
    const empty = videoQuestion({ label: "More videos", required: false });
    const words = { id: uuidv7(), label: "Why this role tapir", help: "", required: false };
    const answers = { ...videoRows(question, [[LINK, NOTE]]), [answerField(words.id)]: "Because okapi" };
    const { hm, role, applicationId } = await setup({ steps: [video()], form: [question, empty, words], answers });
    const other = await addCandidateOk(hm, role.id, { name: "Bea Chen", email: "bea@example.org" });
    const reviewerOf = async (applicationIds: string[]) => {
      const link = await createShareLink(hm, role.id, { label: "Committee", applicationIds });
      if (!link.ok) throw new Error(link.error.message);
      return named(link.data.token);
    };

    const reviewer = await reviewerOf([applicationId, other]);
    const seen = (await getReviewCandidate(reviewer, applicationId))!;
    expect(seen.videos).toStrictEqual([{ questionId: question.id, label: question.label, videos: KEPT.videos }]);
    expect(JSON.stringify(seen)).not.toMatch(/tapir|okapi/);
    expect((await getReviewCandidate(reviewer, other))!.videos).toEqual([]);
    expect(has(await getReviewList(reviewer))).toBe(false);
    // Not picked on this link: nothing at all.
    expect(await getReviewCandidate(await reviewerOf([other]), applicationId)).toBeNull();
  });

  it("is refused, with the rest of the answers, to someone who may not open the candidate", async () => {
    const { hm, interviewer, role, applicationId } = await applied();
    expect(await saveRoleTeam(hm, role.id, { leadId: hm.userId, memberIds: [], limited: true })).toMatchObject({ ok: true });
    await expect(getApplication(interviewer, applicationId)).rejects.toThrow();
    await expect(getComparison(interviewer, role.id, [applicationId, applicationId])).resolves.toBeNull();
  });

  it("names the site from the link alone", () => {
    expect(videoSite("https://www.youtube.com/watch?v=1")).toBe("YouTube");
    expect(videoSite("https://youtu.be/1")).toBe("YouTube");
    expect(videoSite("https://player.vimeo.com/video/1")).toBe("Vimeo");
    expect(videoSite("https://drive.google.com/file/d/1/view")).toBe("Google Drive");
    expect(videoSite("https://notyoutube.com/1")).toBe("notyoutube.com");
    expect(videoSite("https://youtube.com.example.org/1")).toBe("youtube.com.example.org");
  });
});
