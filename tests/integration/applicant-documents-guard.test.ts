import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * INV-8 (story 4.6 review #12): the applicant's own page shows a document with no uploader as one the applicant sent.
 * So only applicant-originated paths may attach a document with a null actor. A new caller of `attachDocumentTx`
 * with `actorUserId: null` must either be the applicant's own upload, added here, or give documents a source column first.
 */
// `inbound-reply-keep.ts` attaches a candidate's emailed files; the applicant's own page leaves those out
// (`applicantViewTx`), since anyone holding the reply address could have sent them.
const APPLICANT_UPLOADS = ["data/access/inbound-reply-keep.ts", "data/hiring/intake.ts", "data/hiring/new-hire-tasks.ts", "data/hiring/step-submit.ts"];

describe("INV-8: a document with no uploader is one the applicant sent", () => {
  it("only the applicant's own upload paths attach a document with no actor", () => {
    const callers = readdirSync("data", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts"))
      .map((f) => join("data", f))
      .filter((f) => /attachDocumentTx\([^;]*actorUserId: null/.test(readFileSync(f, "utf8")))
      .sort();
    expect(callers).toEqual(APPLICANT_UPLOADS);
  });
});
