import { describe, expect, it } from "vitest";
import { FORM_MOVED_MESSAGE, movedApplyPost } from "@/data/http/moved-apply";

describe("story 15.1: a post from the old form's address", () => {
  it("answers 409 with the old form's JSON shape and a reload message", async () => {
    const response = movedApplyPost(new Request("https://hire.example.org/jobs/0190a3f2-1111-7222-8333-444455556666/apply", { method: "POST", body: "x" }))!;
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: { code: "form_changed", message: FORM_MOVED_MESSAGE } });
  });

  it("leaves the new page, the new send address and other requests alone", () => {
    const id = "0190a3f2-1111-7222-8333-444455556666";
    expect(movedApplyPost(new Request(`https://hire.example.org/jobs/${id}/apply`))).toBeNull();
    expect(movedApplyPost(new Request(`https://hire.example.org/jobs/${id}/apply/send`, { method: "POST", body: "x" }))).toBeNull();
    expect(movedApplyPost(new Request(`https://hire.example.org/jobs/${id}`, { method: "POST", body: "x" }))).toBeNull();
  });
});
