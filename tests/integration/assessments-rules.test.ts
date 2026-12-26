// The rules for assessment results, intro videos and result files.

import { describe, expect, it } from "vitest";
import { checkResultFile } from "@/data/core/document-types";
import { checkIntroVideo } from "@/data/hiring/answers";
import { assessmentKeys, assessmentSummary, CLIFTON_THEMES, WORKING_GENIUS_TYPES } from "@/data/hiring/assessments";
import { checkAssessments, isAdjacentWing } from "@/data/hiring/assessment-form";
import { PDF, LOOM, pngOf, DOCX } from "./assessments-setup";

describe("story 4.4: the assessments module (pure)", () => {
  it("D2: the fixed five, the 34 CliftonStrengths themes and the six Working Genius types", () => {
    expect(assessmentKeys).toEqual(["enneagram", "disc", "working_genius", "clifton_strengths", "other"]);
    expect(new Set(CLIFTON_THEMES).size).toBe(34);
    expect(WORKING_GENIUS_TYPES).toHaveLength(6);
  });

  it("Enneagram wings are adjacent (9 and 1 too); DISC secondary differs; Working Genius at most 2 a group, none in two groups; CliftonStrengths top 5 distinct", () => {
    expect(isAdjacentWing(4, 5)).toBe(true);
    expect(isAdjacentWing(9, 1)).toBe(true);
    expect(isAdjacentWing(1, 9)).toBe(true);
    expect(isAdjacentWing(4, 6)).toBe(false);
    expect(checkAssessments({ a_enneagram_type: "4", a_enneagram_wing: "5" })).toEqual({
      ok: true,
      results: [{ assessment: "enneagram", otherName: null, fields: { type: 4, wing: 5 }, notes: null, hasFile: false }],
    });
    expect(checkAssessments({ a_enneagram_type: "10" })).toMatchObject({ ok: false, fields: { a_enneagram_type: expect.any(String) } });
    expect(checkAssessments({ a_enneagram_type: "4", a_enneagram_wing: "7" })).toMatchObject({ ok: false, fields: { a_enneagram_wing: expect.stringContaining("3 or 5") } });
    expect(checkAssessments({ a_enneagram_wing: "5" })).toMatchObject({ ok: false, fields: { a_enneagram_wing: expect.any(String) } });
    expect(checkAssessments({ a_disc_primary: "X" })).toMatchObject({ ok: false, fields: { a_disc_primary: expect.any(String) } });
    expect(checkAssessments({ a_disc_primary: "D", a_disc_secondary: "D" })).toMatchObject({ ok: false, fields: { a_disc_secondary: expect.any(String) } });
    expect(checkAssessments({ a_working_genius_geniuses_1: "Wonder", a_working_genius_geniuses_2: "Invention", a_working_genius_geniuses_3: "Tenacity" })).toMatchObject({
      ok: false,
      fields: { a_working_genius_geniuses: "Choose at most 2." },
    });
    expect(checkAssessments({ a_working_genius_geniuses_1: "Wonder", a_working_genius_frustrations_1: "Wonder" })).toMatchObject({
      ok: false,
      fields: { a_working_genius_frustrations: expect.stringContaining("Wonder") },
    });
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_2: "Juggling" })).toMatchObject({
      ok: false,
      fields: { a_clifton_strengths_themes: "Choose from the 34 CliftonStrengths themes." },
    });
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Woo", a_clifton_strengths_themes_2: "Woo" })).toMatchObject({ ok: false });
    // Gaps would renumber ranks silently: refused.
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_3: "Learner", a_clifton_strengths_themes_5: "Woo" })).toEqual({
      ok: false,
      fields: { a_clifton_strengths_themes: "Fill in the themes in order, without gaps." },
    });
    // "Other" needs a name once it has anything; notes only and a file only count as results; nothing at all is not stored.
    expect(checkAssessments({ a_other_result: "INFJ" })).toMatchObject({ ok: false, fields: { a_other_name: "Name the assessment." } });
    expect(checkAssessments({ a_disc_notes: "Lost the report" })).toMatchObject({ ok: true, results: [{ assessment: "disc", fields: {}, notes: "Lost the report" }] });
    expect(checkAssessments({}, new Set(["clifton_strengths"]))).toMatchObject({ ok: true, results: [{ assessment: "clifton_strengths", hasFile: true }] });
    expect(checkAssessments({ a_enneagram_type: "", a_disc_notes: "  " })).toEqual({ ok: true, results: [] });
    expect(checkAssessments({ a_other_name: "x".repeat(81), a_other_result: "y" })).toMatchObject({ ok: false, fields: { a_other_name: expect.any(String) } });
    expect(checkAssessments({ a_other_name: "MBTI", a_other_result: "y".repeat(501) })).toMatchObject({ ok: false, fields: { a_other_result: expect.any(String) } });
    expect(checkAssessments({ a_disc_notes: "n".repeat(2001) })).toMatchObject({ ok: false, fields: { a_disc_notes: expect.any(String) } });
    expect(assessmentSummary("working_genius", { geniuses: ["Wonder", "Invention"] })).toBe("Working geniuses: Wonder, Invention");
  });

  it("E04-REQ-33: an intro video is one https link (≤ 2,000 chars) with an optional note", () => {
    expect(checkIntroVideo(LOOM, " Hi ")).toEqual({ ok: true, url: LOOM, note: "Hi" });
    expect(checkIntroVideo("http://www.loom.com/share/x", "")).toMatchObject({ ok: false, fields: { url: "Use a link that starts with https://." } });
    expect(checkIntroVideo("javascript:alert(1)", "")).toMatchObject({ ok: false, fields: { url: "Use a link that starts with https://." } });
    expect(checkIntroVideo(`https://example.org/${"a".repeat(2000)}`, "")).toMatchObject({ ok: false, fields: { url: expect.stringContaining("2,001") } });
    expect(checkIntroVideo("", "")).toMatchObject({ ok: false, fields: { url: expect.any(String) } });
    expect(checkIntroVideo("https://user:pw@example.org/v", "")).toMatchObject({ ok: false });
  });

  it("E04-REQ-34: result files are PDF, JPEG or PNG up to 10 MB, refused naming the file", () => {
    expect(checkResultFile("r.pdf", PDF.byteLength, PDF)).toMatchObject({ ok: true, mediaType: "application/pdf" });
    expect(checkResultFile("big.png", 12 * 1024 * 1024, pngOf(16))).toMatchObject({ ok: false, message: '"big.png" is larger than the 10 MB limit.' });
    expect(checkResultFile("r.docx", DOCX.byteLength, DOCX)).toMatchObject({ ok: false, message: '"r.docx" isn\'t a PDF, JPEG or PNG file.' });
  });
});
