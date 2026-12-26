// Shared setup for the job post tests.

import { eq } from "drizzle-orm";
import { afterEach, beforeEach } from "vitest";
import { getRolePosts } from "@/data/access/role-posts";
import { postsView } from "@/data/hiring/role-posts-view";
import { role, rolePosts } from "@/data/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { fakePostsService, setAiPostsServiceForTests, type AiPostsService, type PostsInput } from "@/data/platform/ai-job-posts";
import { actorFor, addUser, openRole, ownerDb, resetDatabase } from "./helpers";

/** The AI-written posting kit and posts. A fake writer throughout: the API is never called. */

export const DESCRIPTION = "Lead our youth ministry.\n\n- Plan Wednesdays\n- Recruit volunteers\n\nThere is a $500 book allowance.";

export function counting(answer: (input: PostsInput) => Promise<string> = (i) => fakePostsService.writePosts(i, 1000)) {
  const inputs: PostsInput[] = [];
  const service: AiPostsService = {
    writePosts: (input) => (inputs.push(input), answer(input)),
    writeOther: (input, request) => (inputs.push(input), fakePostsService.writeOther(input, request, 1000)),
  };
  return { service, inputs };
}

export let tasks: AfterResponseTask[] = [];

export const runTasks = async () => {
  for (const task of tasks.splice(0)) await task();
};

export const stored = async (roleId: string) => (await ownerDb().select().from(rolePosts).where(eq(rolePosts.roleId, roleId)))[0];

export const auto = { mode: "auto", settle: false } as const;

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Youth Pastor");
  await ownerDb().update(role).set({ takesApplications: true, publicDescription: DESCRIPTION, payMin: 52000, payUnit: "year" }).where(eq(role.id, r.id));
  return { hm, chad, roleId: r.id };
}

export const view = async (actor: Awaited<ReturnType<typeof setup>>["hm"], roleId: string) => {
  const state = (await getRolePosts(actor, roleId))!;
  return postsView({
    origin: "https://x.org",
    roleId,
    description: state.page.input.description,
    fields: { title: state.page.input.title, church: "Christ Community Church", town: "Lemont", location: "Lemont, IL", employmentType: null, pay: state.page.pay, applyBy: null, hook: null },
    hash: state.page.hash,
    written: state.row?.written ?? null,
    writtenHash: state.row?.writtenHash ?? null,
    edits: state.row?.edits ?? {},
  });
};

export const good = async (input: PostsInput) => JSON.parse(await fakePostsService.writePosts(input, 1000));

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    tasks = [];
    setAfterResponseForTests((task) => void tasks.push(task));
  });

  afterEach(() => {
    setAiPostsServiceForTests(undefined);
    setAfterResponseForTests(null);
  });
}
