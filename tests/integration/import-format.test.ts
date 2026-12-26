import { describe, expect, it } from "vitest";
import {
  choiceKey,
  distinctValues,
  parseImportDate,
  preselectOutcome,
  preselectStage,
  ratingForSort,
} from "@/data/core/import-values";
import {
  IMPORT_COLUMNS,
  IMPORT_COLUMNS_CSV,
  readImportCsv,
} from "@/data/core/import-format";
import {
  indeedTextName,
  MAX_ZIP_BYTES,
  MAX_ZIP_FILES,
  zipEntryBaseName,
  zipFileProblem,
  zipFiles,
  zipLimitProblem,
} from "@/data/core/import-zip-rules";
import {
  matchFile,
  nameForms,
  normalizeName,
} from "@/data/core/import-file-matching";
import { parseCsv } from "@/data/core/csv";
import { listZip, readZipEntry, ZipReadError } from "@/data/core/import-zip";
import { driveCsv, driveZip, zipOf } from "../fixtures/drive-folder";

describe("import columns and CSV (E02-REQ-33, PRD import format)", () => {
  it("publishes the eight columns as a CSV header", () => {
    expect(IMPORT_COLUMNS).toEqual(["name", "email address", "phone", "source", "stage", "outcome", "decision date", "screening sort"]);
    expect(IMPORT_COLUMNS_CSV).toBe("name,email address,phone,source,stage,outcome,decision date,screening sort\r\n");
    const read = readImportCsv(IMPORT_COLUMNS_CSV);
    expect(read).toMatchObject({ ok: true, file: { rows: [], columns: [...IMPORT_COLUMNS] } });
  });

  it("parses RFC 4180: BOM, CRLF, quoted commas, quotes and line breaks, trailing newline", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["two\nlines", ""],
    ]);
    expect(parseCsv("a,b\n\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\rb")).toEqual([["a"], ["b"]]);
  });

  it("reads the Assist AI export: exact header, blank and mixed-case emails, Indeed relay addresses, trailing newline", () => {
    const read = readImportCsv(driveCsv());
    if (!read.ok) throw new Error(read.message);
    expect(read.file.columns).toEqual([...IMPORT_COLUMNS]);
    expect(read.file.rows).toHaveLength(38);
    expect(read.file.rows[0]).toEqual({
      line: 2,
      name: "Sam Rivera",
      email: "Sam.Rivera@Example.net",
      phone: "(616) 555-0101",
      source: "Referral",
      stage: "First interview",
      outcome: "",
      decisionDate: "",
      screeningSort: "Advance",
    });
    expect(read.file.rows[1].email).toBe("conversation-7f3a9c1e@indeedemail.com");
  });

  it("header aliases, any order, unknown columns ignored, values trimmed; blank lines dropped", () => {
    const read = readImportCsv("Screening Sort,Full Name,E-mail,Notes\n Advance , Ana Cruz , ana@example.org ,x\n,,,\n");
    expect(read).toEqual({
      ok: true,
      file: {
        columns: ["name", "email address", "screening sort"],
        rows: [{ line: 2, name: "Ana Cruz", email: "ana@example.org", phone: "", source: "", stage: "", outcome: "", decisionDate: "", screeningSort: "Advance" }],
      },
    });
  });

  it("E02-UX-80: a file that is not a CSV, or has no name column, is refused with the file's name", () => {
    expect(readImportCsv("PK\u0003\u0004\u0000\u0000binary", "candidates.xlsx")).toEqual({
      ok: false,
      message: "“candidates.xlsx” isn't a CSV file. Export as CSV and try again.",
    });
    expect(readImportCsv("first,last\nAna,Cruz", "people.csv")).toMatchObject({ ok: false, message: expect.stringContaining("“people.csv” isn't a CSV file") });
    expect(readImportCsv("name,Name\nA,B")).toMatchObject({ ok: false, message: "The file has two “name” columns. Keep one and try again." });
  });
});

describe("stage and outcome choices (E02-REQ-57, E02-UX-81..82a)", () => {
  const stages = [
    { id: "s1", name: "Applied" },
    { id: "s2", name: "Questionnaire sent" },
  ];

  it("lists each distinct value with its count, case ignored, first spelling kept", () => {
    const read = readImportCsv("name,stage\nA,Questionnaire sent\nB,questionnaire SENT\nC,Video intro received\nD,\n");
    if (!read.ok) throw new Error(read.message);
    expect(distinctValues(read.file.rows, "stage")).toEqual([
      { key: "questionnaire sent", label: "Questionnaire sent", count: 2 },
      { key: "video intro received", label: "Video intro received", count: 1 },
      { key: "", label: "", count: 1 },
    ]);
  });

  it("pre-selects a stage only on the exact name (any case); others start empty", () => {
    expect(preselectStage("QUESTIONNAIRE SENT", stages)).toBe("s2");
    expect(preselectStage("Video intro received", stages)).toBeNull();
    expect(preselectStage("Questionnaire", stages)).toBeNull();
  });

  it("pre-selects an outcome only on its own name; 'Not selected' is chosen by hand", () => {
    expect(preselectOutcome("Declined")).toBe("declined");
    expect(preselectOutcome("hired")).toBe("hired");
    expect(preselectOutcome("Withdrawn")).toBe("withdrew");
    expect(preselectOutcome("Not selected")).toBeNull();
    expect(preselectOutcome("")).toBe("none");
    expect(choiceKey("  Not Selected ")).toBe("not selected");
  });
});

describe("dates and sorts (E02-REQ-62, E02-REQ-65)", () => {
  it("reads YYYY-MM-DD and M/D/YYYY at 12:00 UTC; blank is null; anything else is invalid", () => {
    expect(parseImportDate("2025-05-01")).toEqual(new Date("2025-05-01T12:00:00Z"));
    expect(parseImportDate("5/1/2025")).toEqual(new Date("2025-05-01T12:00:00Z"));
    expect(parseImportDate("12/31/2024")).toEqual(new Date("2024-12-31T12:00:00Z"));
    expect(parseImportDate("  ")).toBeNull();
    for (const bad of ["2025-02-30", "13/1/2025", "May 1, 2025", "2025/05/01", "1/5/25", "yesterday"]) expect(parseImportDate(bad)).toBe("invalid");
  });

  it("Advance → strong, Maybe → maybe, Pass → not_a_fit, blank → unrated; never top candidate", () => {
    expect(ratingForSort("Advance")).toBe("strong");
    expect(ratingForSort("maybe")).toBe("maybe");
    expect(ratingForSort(" PASS ")).toBe("not_a_fit");
    expect(ratingForSort("")).toBeNull();
    expect(ratingForSort("Top")).toBe("invalid");
  });
});

describe("file name matching (AD-22, E02-REQ-63, 64, 69)", () => {
  it("normalizes NFKC, case, and runs of spaces, _ - . ,", () => {
    expect(normalizeName("Solis-Hartwell, Marina - Resume")).toBe("solis hartwell marina resume");
    expect(normalizeName("ＳＡＭ__Rivera..cover")).toBe("sam rivera cover");
  });

  it("name forms are first-last and every last-first rotation", () => {
    expect(nameForms("Mary Ann Smith")).toEqual(["mary ann smith", "ann smith mary", "smith mary ann"]);
    expect(nameForms("Cher")).toEqual(["cher"]);
  });

  const sam = { rowIndex: 0, forms: nameForms("Sam Rivera") };
  const marina = { rowIndex: 1, forms: nameForms("Marina Solis-Hartwell") };

  it("either order: two files to Sam, one to Marina", () => {
    expect(matchFile("Sam Rivera resume.pdf", [sam, marina])).toEqual([0]);
    expect(matchFile("sam_rivera-cover.docx", [sam, marina])).toEqual([0]);
    expect(matchFile("Solis-Hartwell, Marina - Resume.pdf", [sam, marina])).toEqual([1]);
  });

  it("a different surname, a nickname, a generic name or a longer surname match no one", () => {
    expect(matchFile("marina-hartwell-original-application.HTML", [sam, marina])).toEqual([]);
    expect(matchFile("samuel-rivera-original-application.HTML", [sam, marina])).toEqual([]);
    expect(matchFile("Profile.pdf", [sam, marina])).toEqual([]);
    expect(matchFile("Sam Riverado.pdf", [sam, marina])).toEqual([]);
  });

  it("a name that begins two candidates' names matches both", () => {
    const ana = { rowIndex: 2, forms: nameForms("Ana Cruz") };
    const anaDiaz = { rowIndex: 3, forms: nameForms("Ana Cruz Diaz") };
    expect(matchFile("Ana Cruz Diaz - Resume.pdf", [ana, anaDiaz])).toEqual([2, 3]);
    expect(matchFile("Ana Cruz.pdf", [ana, anaDiaz])).toEqual([2]);
  });
});

describe("ZIP entries and limits (AD-22, E02-REQ-66)", () => {
  it("reads base names; skips folders, __MACOSX and dot files", () => {
    expect(zipEntryBaseName("Applications/Sam Rivera resume.pdf")).toBe("Sam Rivera resume.pdf");
    expect(zipEntryBaseName("Resume.pdf")).toBe("Resume.pdf");
    expect(zipEntryBaseName("Applications/")).toBeNull();
    expect(zipEntryBaseName("__MACOSX/Applications/._Resume.pdf")).toBeNull();
    expect(zipEntryBaseName("Applications/.DS_Store")).toBeNull();
    expect(zipFiles([{ path: "Applications/", size: 0 }, { path: "Applications/a.pdf", size: 3 }])).toEqual([{ path: "Applications/a.pdf", size: 3, name: "a.pdf" }]);
  });

  it("limits: 50 MB and 200 files", () => {
    const files = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `Applications/f${i}.pdf`, size: 10 }));
    expect(zipLimitProblem(MAX_ZIP_BYTES, files(MAX_ZIP_FILES))).toBeNull();
    expect(zipLimitProblem(MAX_ZIP_BYTES + 1, null)).toBe("The ZIP file is larger than the 50 MB limit. Download fewer files and try again.");
    expect(zipLimitProblem(1000, files(201))).toBe("The ZIP file holds more than 200 files. Download fewer files and try again.");
    // Folders and __MACOSX entries do not count.
    expect(zipLimitProblem(1000, [...files(200), { path: "Applications/", size: 0 }, { path: "__MACOSX/x", size: 1 }])).toBeNull();
  });

  it("refused types and sizes are skipped with the cause; .html/.htm/.HTML and .odt are kept", () => {
    expect(zipFileProblem("intro.mp4", 1000)).toBe("Not a PDF, Word, OpenDocument, text, HTML, JPEG or PNG file.");
    expect(zipFileProblem("Sam Rivera portfolio.pages", 1000)).toBe("Not a PDF, Word, OpenDocument, text, HTML, JPEG or PNG file.");
    expect(zipFileProblem("Resume.pdf", 30 * 1024 * 1024)).toBe("Larger than the 25 MB limit.");
    expect(zipFileProblem("page.HTML", 30 * 1024 * 1024)).toBe("Larger than the 25 MB limit.");
    expect(zipFileProblem("page.htm", 10)).toBeNull();
    expect(zipFileProblem("References.odt", 10)).toBeNull();
    expect(zipFileProblem("headshot.jpeg", 10)).toBeNull();
  });

  it("names the Indeed text file and shortens long base names to 255 characters", () => {
    expect(indeedTextName("marina-hartwell-original-application.HTML")).toBe("marina-hartwell-original-application (Indeed application).txt");
    const long = indeedTextName(`${"x".repeat(300)}.html`);
    expect(long).toHaveLength(255);
    expect(long.endsWith(" (Indeed application).txt")).toBe(true);
  });

  it("lists a ZIP without inflating it and reads one entry alone; a non-ZIP is refused", () => {
    const zip = driveZip();
    const entries = listZip(zip);
    expect(entries[0]).toEqual({ path: "Applications/", size: 0 });
    expect(zipFiles(entries)).toHaveLength(64);
    const resume = readZipEntry(zip, "Applications/Sam Rivera resume.pdf");
    expect(new TextDecoder().decode(resume!.slice(0, 5))).toBe("%PDF-");
    expect(readZipEntry(zip, "Applications/missing.pdf")).toBeNull();
    expect(() => listZip(new TextEncoder().encode("not a zip"))).toThrow(ZipReadError);
    expect(listZip(zipOf([{ path: "a.txt", bytes: new TextEncoder().encode("hello") }]))).toEqual([{ path: "a.txt", size: 5 }]);
  });
});
