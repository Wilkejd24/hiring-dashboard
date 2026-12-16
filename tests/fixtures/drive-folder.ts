import { zipSync, type Zippable } from "fflate";

/**
 * A synthetic copy of the shapes of a real Assist AI export and its Drive
 * folder ZIP (story 2.4 Design notes, BMad HQ 2026-12-14). Every name, email
 * address and document here is made up; nothing is committed as a binary.
 *
 * The folder: 64 files under `Applications/` — 33 Indeed `.HTML` pages, 17
 * PDFs, 9 `.docx` (2 exported from Google Docs), 3 `.odt`, 1 `.txt`, 1 `.jpg`.
 * Both name styles appear ("First Last …" and "Last, First - …"). Three files
 * match no candidate: a short surname on an Indeed page
 * (`victoria-buechner-original-application.HTML` against "Victoria
 * Perri-Buechner"), a nickname (`samuel-rivera-…` against "Sam Rivera") and a
 * generic name (`Profile.pdf`). Five rows have no files.
 */

const enc = (text: string) => new TextEncoder().encode(text);

export const DRIVE_ZIP_NAME = "Applications-20261214T163005Z-1-001.zip";
export const DRIVE_CSV_NAME = "worship-director-export.csv";

export type DriveCandidate = {
  first: string;
  last: string;
  email: string;
  phone: string;
  source: string;
  stage: string;
  outcome: string;
  date: string;
  sort: string;
};

const FIRST = ["Ana", "Ben", "Carla", "Dev", "Elena", "Femi", "Grace", "Hugo", "Iris", "Jon", "Kemi", "Liam", "Maya", "Nico", "Olga", "Pablo", "Quinn", "Rosa", "Seth", "Tara", "Uma", "Vic", "Wren", "Xena", "Yusuf", "Zoe", "Abel", "Bea", "Cole", "Dina", "Eli", "Faye", "Gus", "Hana", "Ivo", "Jade"];
const LAST = ["Abara", "Bolt", "Castillo", "Dunmore", "Esposito", "Fairweather", "Garnet", "Holloway", "Ilic", "Jardine", "Kowal", "Lindqvist", "Marsh", "Novak", "Okafor", "Pryce", "Quist", "Ruiz", "Sandoval", "Thorne", "Ueda", "Vance", "Whitlock", "Xu", "Yardley", "Zamora", "Ashby", "Brennan", "Calloway", "Delacroix", "Eastwood", "Fenwick", "Galloway", "Hartmann"];
const STAGES = ["New", "Screened", "Questionnaire sent", "Questionnaire received", "Video intro sent", "First interview", "Closed"];
const SORTS = ["Advance", "Maybe", "Pass", ""];
const SOURCES = ["Indeed", "Church website", "Referral", ""];

/** 38 rows: Sam Rivera, Victoria Perri-Buechner, then 36 generated people. */
export function driveCandidates(): DriveCandidate[] {
  const rows: DriveCandidate[] = [
    { first: "Sam", last: "Rivera", email: "Sam.Rivera@Example.net", phone: "(616) 555-0101", source: "Referral", stage: "First interview", outcome: "", date: "", sort: "Advance" },
    { first: "Victoria", last: "Perri-Buechner", email: "conversation-7f3a9c1e@indeedemail.com", phone: "", source: "Indeed", stage: "Questionnaire received", outcome: "", date: "", sort: "Maybe" },
  ];
  for (let i = 0; i < 36; i += 1) {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i * 7 + 3) % LAST.length];
    const declined = i % 6 === 5;
    rows.push({
      first,
      last,
      // Blank emails, Indeed relay addresses and plain ones.
      email: i % 5 === 0 ? "" : i % 3 === 0 ? `conversation-${(0x1000 + i).toString(16)}aa${i}@indeedemail.com` : `${first}.${last}@example.org`.toLowerCase(),
      phone: i % 4 === 0 ? `(616) 555-01${String(10 + i).padStart(2, "0")}` : "",
      source: SOURCES[i % SOURCES.length],
      stage: declined ? "Closed" : STAGES[i % (STAGES.length - 1)],
      outcome: declined ? "Declined" : "",
      date: declined && i % 12 === 5 ? `2025-0${(i % 9) + 1}-1${i % 9}` : "",
      sort: SORTS[i % SORTS.length],
    });
  }
  return rows;
}

const csvField = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The export: the published header exactly, one row per candidate, a trailing newline. */
export function driveCsv(rows: DriveCandidate[] = driveCandidates()): string {
  const lines = ["name,email address,phone,source,stage,outcome,decision date,screening sort"];
  for (const r of rows) {
    lines.push([`${r.first} ${r.last}`, r.email, r.phone, r.source, r.stage, r.outcome, r.date, r.sort].map(csvField).join(","));
  }
  return `${lines.join("\n")}\n`;
}

const PDF = (who: string) => enc(`%PDF-1.4\n% synthetic resume for ${who}\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n`);
const ZIPPED = (who: string) => new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, ...enc(`synthetic document for ${who}`)]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);

/** An Indeed application page: script, style and markup around the visible text. */
export function indeedPage(name: string): Uint8Array {
  return enc(
    [
      "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Indeed application</title>",
      "<style>body { font-family: Arial; } .hidden { display: none }</style>",
      "<script>window.dataLayer = []; function track() { return 'tracking'; }</script></head>",
      `<body><div class="app"><h1>${name}</h1><p>Applied for Worship Director &amp; Music</p>`,
      "<ul><li>Led worship for 6 years</li><li>Fluent in Spanish</li></ul>",
      "<!-- internal note: not visible --><noscript>Enable JavaScript</noscript></div></body></html>",
    ].join("\n"),
  );
}

export type DriveFile = { path: string; bytes: Uint8Array };

/** The 64 files, each under `Applications/`. */
export function driveFiles(rows: DriveCandidate[] = driveCandidates()): DriveFile[] {
  const files: DriveFile[] = [];
  const add = (name: string, bytes: Uint8Array) => files.push({ path: `Applications/${name}`, bytes });
  const [sam, victoria, ...others] = rows;
  const name = (c: DriveCandidate) => `${c.first} ${c.last}`;
  const dashed = (c: DriveCandidate) => `${c.first}-${c.last}`.toLowerCase();

  // Sam: either order matches; the Indeed page uses a nickname (unmatched).
  add("Sam Rivera resume.pdf", PDF(name(sam)));
  add("sam_rivera-cover.docx", ZIPPED(name(sam)));
  add("samuel-rivera-original-application.HTML", indeedPage("Samuel Rivera"));
  // Victoria: "Last, First" résumé matches; the Indeed page drops a surname (unmatched).
  add("Perri-Buechner, Victoria - Resume.pdf", PDF(name(victoria)));
  add("victoria-buechner-original-application.HTML", indeedPage("Victoria Buechner"));
  // A generic name matches no one.
  add("Profile.pdf", PDF("someone"));

  // 31 more Indeed pages (33 in all); the last five generated rows have no files.
  const withFiles = others.slice(0, 31);
  for (const c of withFiles) add(`${dashed(c)}-original-application.HTML`, indeedPage(name(c)));
  // 14 more PDFs (17 in all), alternating name styles.
  withFiles.slice(0, 14).forEach((c, i) => add(i % 2 ? `${c.last}, ${c.first} - Resume.pdf` : `${name(c)} resume.pdf`, PDF(name(c))));
  // 6 more .docx cover letters and 2 Google Docs exports (9 in all).
  withFiles.slice(14, 20).forEach((c) => add(`${c.first.toLowerCase()}_${c.last.toLowerCase()}-cover.docx`, ZIPPED(name(c))));
  withFiles.slice(20, 22).forEach((c) => add(`${c.last}, ${c.first} - References (Google Docs).docx`, ZIPPED(name(c))));
  // 3 .odt, 1 .txt, 1 .jpg.
  withFiles.slice(22, 25).forEach((c) => add(`${name(c)} - References.odt`, ZIPPED(name(c))));
  add(`${dashed(withFiles[25])}-notes.txt`, enc(`Phone screen notes for ${name(withFiles[25])}.\nGood fit for the team.\n`));
  add(`${name(withFiles[26])} certificate.jpg`, JPEG);
  return files;
}

/** The names of the three files that match no candidate. */
export const UNMATCHED_FILES = ["samuel-rivera-original-application.HTML", "victoria-buechner-original-application.HTML", "Profile.pdf"];

/** The ZIP as Drive builds it: a top-level `Applications/` folder entry, then the files. */
export function driveZip(files: DriveFile[] = driveFiles()): Uint8Array {
  const tree: Zippable = { "Applications/": new Uint8Array(0) };
  for (const f of files) tree[f.path] = f.bytes;
  return zipSync(tree, { level: 6, mtime: new Date("2026-12-14T16:30:00Z") });
}

/** Any set of files as a ZIP (paths as given). */
export function zipOf(files: DriveFile[]): Uint8Array {
  const tree: Zippable = {};
  for (const f of files) tree[f.path] = f.bytes;
  return zipSync(tree, { level: 6, mtime: new Date("2026-12-14T16:30:00Z") });
}

/** The second ZIP: a `.pages` file (skipped with its cause) and a `.jpeg` (kept). */
export function secondDriveZip(): Uint8Array {
  return zipOf([
    { path: "Applications/Sam Rivera portfolio.pages", bytes: ZIPPED("Sam Rivera") },
    { path: "Applications/Sam Rivera headshot.jpeg", bytes: JPEG },
  ]);
}

export const fixtureBytes = { PDF, ZIPPED, JPEG, enc };
