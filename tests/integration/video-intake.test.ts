// Applying to a role that asks for videos: the server checks and stores the links.

import { describe, expect, it } from "vitest";
import { FORM_CHANGED } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { saveSteps } from "@/data/access/steps";
import { videoField } from "@/data/hiring/answer-fields";
import { application, applicationFormAnswer } from "@/data/hiring/schema";
import { tooManyVideos, VIDEOS_REQUIRED } from "@/data/hiring/video-answers";
import { getDb } from "@/data/platform/db";
import { openRole } from "./helpers";
import { apply, FORM_TEXT, formQuestions, people, suiteHooks } from "./steps-setup";
import { videoQuestion, videoRows, VIDEOS_LABEL_TEXT } from "./video-setup";

const LINK_A = "https://example.org/watch/a";
const LINK_B = "https://video.example.org/b";

suiteHooks();

async function listed(form: Parameters<typeof saveSteps>[2]) {
  const { hm } = await people();
  const role = await openRole(hm, "Teaching Pastor");
  await updateRolePublic(hm, role.id, { publicDescription: "Teach.", takesApplications: true });
  expect((await saveSteps(hm, role.id, form)).ok).toBe(true);
  return role;
}

const stored = async () => (await getDb().select().from(applicationFormAnswer))[0]?.content;

describe("applying with video links", () => {
  it("refuses a bad link, a missing required one and six by hand, and saves nothing", async () => {
    const question = videoQuestion();
    const role = await listed({ candidateSteps: [], formQuestions: [question] });
    const bad = await apply(role.id, videoRows(question, [[LINK_A], ["http://example.org/b"]]));
    expect(bad).toMatchObject({ status: 400, body: { error: { fields: { [videoField(question.id, 1, "url")]: "Use a link that starts with https://." } } } });
    const none = await apply(role.id, videoRows(question, [["", ""]]));
    expect(none).toMatchObject({ status: 400, body: { error: { fields: { [videoField(question.id, 0, "url")]: VIDEOS_REQUIRED } } } });
    const six = await apply(role.id, videoRows(question, [1, 2, 3, 4, 5, 6].map((n) => [`${LINK_A}${n}`])));
    expect(six).toMatchObject({ status: 400, body: { error: { fields: { [videoField(question.id, 3, "url")]: tooManyVideos(3) } } } });
    expect(await getDb().select().from(application)).toHaveLength(0);
  });

  it("stores the links beside a readable answer, next to the words answers; a question not on the form is ignored", async () => {
    const question = videoQuestion();
    const [words] = formQuestions();
    const role = await listed({ candidateSteps: [], formQuestions: [words, question] });
    const other = videoQuestion();
    const posted = { [`q_${words.id}`]: "North", ...videoRows(question, [[LINK_A, "Sunday sermon"], [LINK_B], [LINK_A]]), ...videoRows(other, [["https://example.org/not-asked"]]) };
    expect((await apply(role.id, posted)).status).toBe(200);
    expect(await stored()).toStrictEqual([
      { questionId: words.id, label: FORM_TEXT.req, answer: "North" },
      {
        questionId: question.id,
        label: VIDEOS_LABEL_TEXT,
        answer: `Sunday sermon: ${LINK_A}\n${LINK_B}`,
        videos: [{ url: LINK_A, note: "Sunday sermon" }, { url: LINK_B, note: "" }],
      },
    ]);
  });

  it("asks a page loaded before a required video question to reload", async () => {
    const role = await listed({ candidateSteps: [], formQuestions: [videoQuestion()] });
    expect(await apply(role.id)).toMatchObject({ status: 409, body: { error: { message: FORM_CHANGED } } });
  });

  it("stores an optional video question left empty as no answer", async () => {
    const question = videoQuestion({ required: false });
    const role = await listed({ candidateSteps: [], formQuestions: [question] });
    expect((await apply(role.id)).status).toBe(200);
    expect(await stored()).toStrictEqual([{ questionId: question.id, label: VIDEOS_LABEL_TEXT, answer: "" }]);
  });
});
