/**
 * Five made-up resumes as Word files, one per layout story "A Word resume opens in the portal" names. Every person,
 * church, school and address in them is invented.
 */

import { deflateRawSync, deflateSync } from "node:zlib";
import { bullet, columns, heading, link, para, picture, run, table, textBox, wordFile } from "./word-parts.ts";

/** A made-up portrait: a plain head and shoulders on a colour, as a PNG. */
export function portraitPng(size = 120): Uint8Array {
  const rows: number[] = [];
  for (let y = 0; y < size; y++) {
    rows.push(0);
    for (let x = 0; x < size; x++) {
      const head = Math.hypot(x - size / 2, y - size * 0.38) < size * 0.2;
      const body = Math.hypot(x - size / 2, y - size * 1.05) < size * 0.4;
      rows.push(...(head || body ? [235, 224, 201] : [95, 72, 61]));
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  header.set([8, 2, 0, 0, 0], 8);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const at = new DataView(out.buffer);
    at.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    let c = 0xffffffff;
    for (const b of out.subarray(4, 8 + data.length)) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    at.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
    return out;
  };
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(new Uint8Array(rows))), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

const name = (text: string) => para(run(text), { style: "Title" });
const job = (title: string, dates: string, edge = 10200) => para(run(title, { bold: true }) + run(`\t${dates}`), { rightTab: edge });

const experienceAt = (edge?: number) => [
  heading("Experience"),
  job("Worship Director, Example Valley Church", "2021 – present", edge),
  bullet("Lead a volunteer team of 24 musicians and vocalists across two Sunday services."),
  bullet("Plan the service order with the teaching team four weeks ahead."),
  bullet("Started a monthly training night for new volunteers."),
  job("Student Ministry Associate, Sample Hills Chapel", "2018 – 2021", edge),
  bullet("Led weekly gatherings for about 60 students and their small group leaders."),
  bullet("Organized two summer retreats, including budget and safety plans."),
].join("");
const experience = experienceAt();

const education = [heading("Education"), para(run("B.A. in Music Ministry", { bold: true }) + run(", Invented State College, 2018"))].join("");

const skills = [heading("Skills"), bullet("Piano, acoustic guitar, vocal coaching"), bullet("Planning Center scheduling"), bullet("Volunteer recruiting and care")].join("");

export const plainResume = (): Uint8Array =>
  wordFile({
    body:
      name("Jordan Sample") +
      para(run("Springfield · 555-0100 · ") + link("rMail", "jordan.sample@example.org") + run(" · ") + link("rSite", "example.org/jordan")) +
      heading("Profile") +
      para(run("Worship leader with eight years of experience building teams that stay. I care about clear plans, kind feedback and songs a whole room can sing.")) +
      experience +
      education +
      skills,
    rels: [
      { id: "rMail", type: "hyperlink", target: "mailto:jordan.sample@example.org" },
      { id: "rSite", type: "hyperlink", target: "https://example.org/jordan" },
    ],
  });

export const twoColumnResume = (): Uint8Array =>
  wordFile({
    body:
      name("Riley Placeholder") +
      para(run("Children's ministry · Springfield · riley@example.org")) +
      columns(1) +
      heading("Profile") +
      para(run("I build children's programs that parents trust and volunteers enjoy serving in.")) +
      skills +
      education +
      heading("References") +
      para(run("Available on request.")) +
      para('<w:r><w:br w:type="column"/></w:r>') +
      experienceAt(4800),
    cols: 2,
  });

export const tableResume = (): Uint8Array => {
  const side = [heading("Contact"), para(run("Springfield")), para(run("555-0101")), para(run("casey@example.org")), skills].join("");
  return wordFile({
    body: name("Casey Fictional") + table([[side, experienceAt(6700) + education]], [3200, 7000], false) + heading("Availability") + table([[para(run("Day", { bold: true })), para(run("Hours", { bold: true }))], [para(run("Sunday")), para(run("7am – 1pm"))], [para(run("Wednesday")), para(run("5pm – 9pm"))]], [3000, 3000]),
  });
};

export const textBoxResume = (): Uint8Array => {
  const contact = [para(run("Contact", { bold: true, color: "1F3864" })), para(run("Springfield")), para(run("555-0102")), para(run("avery@example.org")), para(run("Skills", { bold: true, color: "1F3864" })), para(run("Sound mixing")), para(run("Video editing"))].join("");
  return wordFile({
    body:
      para(picture("rPhoto", 110, 110) + textBox(contact, 470, 0, 180, 250)) +
      name("Avery Madeup") +
      para(run("Production and media lead")) +
      para(run(" ")) +
      para(run(" ")) +
      experience +
      education,
    rels: [{ id: "rPhoto", type: "image", target: "media/photo.png" }],
    media: { "photo.png": portraitPng() },
  });
};

/** As Google Docs exports: its own font, styles written out on the runs, no theme. */
export const googleDocsResume = (): Uint8Array =>
  wordFile({
    font: "Arial",
    body:
      para(run("Morgan Invented", { bold: true, size: 20 }), { align: "center" }) +
      para(run("Springfield | morgan@example.org | 555-0103"), { align: "center" }) +
      para(run("SUMMARY", { bold: true, size: 12 })) +
      para(run("Administrator who keeps a church office calm: calendars, rooms, bulletins and the people who call.")) +
      para(run("EXPERIENCE", { bold: true, size: 12 })) +
      job("Office Coordinator — Demo Street Fellowship", "Mar 2020 – Present") +
      bullet("Manage the building calendar for 30 recurring groups.") +
      bullet("Publish the weekly bulletin and email.") +
      job("Front Desk — Example Family Clinic", "2016 – 2020") +
      bullet("Greeted visitors, scheduled appointments and handled billing questions.") +
      para(run("EDUCATION", { bold: true, size: 12 })) +
      para(run("A.A. in Business, Sample Community College")),
  });

export const WORD_RESUMES = {
  plain: plainResume,
  "two-columns": twoColumnResume,
  table: tableResume,
  "text-boxes": textBoxResume,
  "google-docs": googleDocsResume,
};

/** A Word file locked with a password is not a ZIP at all: it is an OLE compound file (its first bytes). */
export const lockedWord = (): Uint8Array => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)]);
/** Starts like a ZIP and is not one. */
export const damagedWord = (): Uint8Array => new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(200).fill(7)]);
/** A few bytes that unpack to 9 MB. */
export const oversizedWord = (): Uint8Array => packedEntry("word/document.xml", deflateRawSync(new Uint8Array(9_000_000)), 9_000_000);

/** A ZIP of one deflated entry. */
function packedEntry(entry: string, packed: Uint8Array, size: number): Uint8Array {
  const nameBytes = new TextEncoder().encode(entry);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(8, 8, true);
  local.setUint32(18, packed.length, true);
  local.setUint32(22, size, true);
  local.setUint16(26, nameBytes.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(10, 8, true);
  central.setUint32(20, packed.length, true);
  central.setUint32(24, size, true);
  central.setUint16(28, nameBytes.length, true);
  const start = 30 + nameBytes.length + packed.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, 46 + nameBytes.length, true);
  end.setUint32(16, start, true);
  const parts = [new Uint8Array(local.buffer), nameBytes, packed, new Uint8Array(central.buffer), nameBytes, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
