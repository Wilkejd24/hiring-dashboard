// Answers that are refused, and the one retry.

import { describe, expect, it, vi } from "vitest";
import { getRolePosts, POSTS_WRONG_PAY, writeRolePosts } from "@/data/access/role-posts";
import { isWritingDue } from "@/data/hiring/role-posts";
import { moneyAmounts } from "@/data/hiring/role-posts-check";
import { AiDraftError } from "@/data/platform/ai";
import { anthropicPostsService, fakePostsService, setAiPostsServiceForTests } from "@/data/platform/ai-job-posts";
import { DESCRIPTION, counting, auto, setup, view, good, setUpFile } from "./role-posts-setup";

setUpFile();

describe("a run that gives nothing keeps the text built by code", () => {
  const cases: [string, () => Promise<string>][] = [
    ["an API failure", async () => Promise.reject(new AiDraftError("timeout"))],
    ["an answer that isn't JSON", async () => "Sure! Here you go."],
  ];
  for (const [name, answer] of cases) {
    it(name, async () => {
      const { hm, roleId } = await setup();
      const fake = counting(answer);
      setAiPostsServiceForTests(fake.service);
      expect(await writeRolePosts(hm, roleId, auto)).toMatchObject({ ok: false, error: { code: "ai_failed" } });
      const texts = await view(hm, roleId);
      expect(texts.kit.text).toBe(DESCRIPTION);
      expect(texts.facebook.written).toBe(false);
      // Backs off: no loop.
      expect(await writeRolePosts(hm, roleId, auto)).toMatchObject({ ok: true, data: { skip: "backing_off" } });
      // The API failing is one call; a refused answer gets one more try.
      expect(fake.inputs).toHaveLength(name === "an API failure" ? 1 : 2);
      expect(isWritingDue((await getRolePosts(hm, roleId))!)).toBe(false);
    });
  }
});

describe("a refused piece", () => {
  const cases: [string, "facebook" | "email" | "instagram" | "linkedin" | "kit" | "bulletin", Record<string, unknown>][] = [
    ["a link", "facebook", { facebook: "Apply at https://evil.example" }],
    ["HTML", "kit", { opening: "<script>x</script>" }],
    ["a hashtag", "email", { email: "Come along #hiring" }],
    ["a bare web address", "instagram", { instagram: "See jobs.evil.org today." }],
    ["a stock word", "linkedin", { linkedin: "A dynamic role." }],
    ["a number the job page doesn't have", "email", { email: "Care for 40 volunteers." }],
    ["a pay figure that isn't the job's", "bulletin", { bulletin: "Pays $60k." }],
    ["an opening with the church's name", "facebook", { facebook: "Christ Community Church needs you." }],
    ["words about the candidate instead of to them", "linkedin", { linkedin: "This person welcomes guests." }],
    ["too many words", "instagram", { instagram: "word ".repeat(90) }],
  ];
  for (const [name, piece, broken] of cases) {
    it(`for ${name} falls back alone`, async () => {
      const { hm, roleId } = await setup();
      const fake = counting(async (i) => JSON.stringify({ ...(await good(i)), ...broken }));
      setAiPostsServiceForTests(fake.service);
      expect((await writeRolePosts(hm, roleId, auto)).ok).toBe(true);
      expect(fake.inputs).toHaveLength(2);
      const texts = await view(hm, roleId);
      for (const key of ["kit", "facebook", "instagram", "linkedin", "email", "bulletin"] as const) expect([key, texts[key].written]).toEqual([key, key !== piece]);
    });
  }

  it("asks once for two bad pieces alone, then uses the template for the one still bad", async () => {
    const { hm, roleId } = await setup();
    const redos: ({ problem: string; fields: string[] } | undefined)[] = [];
    setAiPostsServiceForTests({
      writeOther: fakePostsService.writeOther,
      writePosts: async (input, _ms, redo) => {
        redos.push(redo);
        const answer = await good(input);
        if (!redo) return JSON.stringify({ ...answer, facebook: "A vital job.", email: "Care for 40 volunteers." });
        return JSON.stringify({ facebook: answer.facebook, facebookAsk: answer.facebookAsk, emailSubject: answer.emailSubject, email: "A vital job.", emailAsk: answer.emailAsk });
      },
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await writeRolePosts(hm, roleId, auto)).ok).toBe(true);
    expect(redos).toHaveLength(2);
    expect(redos[1]!.fields).toEqual(["facebook", "facebookAsk", "emailSubject", "email", "emailAsk"]);
    expect(redos[1]!.problem).toMatch(/facebook.*email/s);
    expect(logged.mock.calls).toEqual([["role_posts.pieces_refused", [{ piece: "email", code: "bad_draft" }]]]);
    logged.mockRestore();
    const texts = await view(hm, roleId);
    for (const key of ["kit", "facebook", "instagram", "linkedin", "email", "bulletin"] as const) expect([key, texts[key].written]).toEqual([key, key !== "email"]);
    expect(isWritingDue((await getRolePosts(hm, roleId))!)).toBe(false);
    expect(await writeRolePosts(hm, roleId, auto)).toMatchObject({ ok: true, data: { skip: "current" } });
    expect(redos).toHaveLength(2);
  });

  it("sends the retry's schema with those fields only", async () => {
    let body: { output_config?: { format?: { schema?: { required?: string[] } } } } = {};
    const replay = (async (_url: unknown, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return Response.json({ id: "msg_1", type: "message", role: "assistant", model: "m", stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: { input_tokens: 1, output_tokens: 1 } });
    }) as typeof fetch;
    const input = { title: "Organist", church: "C", town: "T", location: "T", jobType: null, hook: null, description: "d" };
    await anthropicPostsService("k", replay).writePosts(input, 5000, { problem: "p", fields: ["bulletin"] });
    expect(body.output_config?.format?.schema?.required).toEqual(["bulletin"]);
  });

  it("keeps the first answer's good pieces when the retry breaks them", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests({
      writeOther: fakePostsService.writeOther,
      writePosts: async (input, _ms, redo) => JSON.stringify({ ...(await good(input)), ...(redo ? { facebook: "A vital job." } : { email: "A vital job." }) }),
    });
    await writeRolePosts(hm, roleId, auto);
    const texts = await view(hm, roleId);
    expect([texts.facebook.written, texts.email.written]).toEqual([true, true]);
  });

  it("repairs dashes, exclamation points and emoji without asking again", async () => {
    const { hm, roleId } = await setup();
    const fake = counting(async (i) => JSON.stringify({ ...(await good(i)), facebookAsk: "Know someone \u2014 anyone? Send it on! \u{1F64C}" }));
    setAiPostsServiceForTests(fake.service);
    await writeRolePosts(hm, roleId, auto);
    expect(fake.inputs).toHaveLength(1);
    expect((await view(hm, roleId)).facebook.text).toContain("Know someone, anyone? Send it on.");
  });

  it("leaves the old text when \"Write again\" is refused", async () => {
    const { hm, roleId } = await setup();
    setAiPostsServiceForTests(fakePostsService);
    await writeRolePosts(hm, roleId, auto);
    const before = await view(hm, roleId);
    setAiPostsServiceForTests(counting(async (i) => JSON.stringify({ ...(await good(i)), bulletin: "Pays $60k." })).service);
    expect(await writeRolePosts(hm, roleId, { mode: "again", piece: "bulletin" })).toMatchObject({ ok: false, error: { message: POSTS_WRONG_PAY } });
    expect((await view(hm, roleId)).bulletin).toEqual(before.bulletin);
  });
});

describe("the one retry", () => {
  it("sends the reason back once, and uses the answer that fixes it", async () => {
    const { hm, roleId } = await setup();
    const problems: (string | undefined)[] = [];
    setAiPostsServiceForTests({
      writeOther: fakePostsService.writeOther,
      writePosts: async (input, _ms, redo) => (problems.push(redo?.problem), JSON.stringify(redo ? await good(input) : { ...(await good(input)), bulletin: "A vital job." })),
    });
    expect((await writeRolePosts(hm, roleId, auto)).ok).toBe(true);
    expect(problems).toEqual([undefined, expect.stringContaining('"vital"')]);
  });

  it("reads money amounts", () => {
    expect(moneyAmounts("$52k, $18.50 an hour, 40,000 dollars, 30 hours")).toEqual([52000, 18.5, 40000]);
  });
});
