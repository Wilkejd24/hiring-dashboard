// Guards the Drizzle migration journal. Drizzle applies only journal entries
// whose `when` is later than the last one applied, so an entry that is out of
// order is silently skipped on the live database. This test reads files only.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(__dirname, "../../db/migrations");
const journal = JSON.parse(readFileSync(path.join(dir, "meta/_journal.json"), "utf8")) as {
  entries: { idx: number; when: number; tag: string }[];
};
const entries = journal.entries;
const number = (tag: string) => Number(tag.slice(0, 4));

describe("migration journal", () => {
  it("has entries", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it("strictly increases idx down the journal (gaps allowed)", () => {
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i].idx, entries[i].tag).toBeGreaterThan(entries[i - 1].idx);
    }
  });

  it("strictly increases `when` down the journal", () => {
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i].when, `${entries[i].tag} must be later than ${entries[i - 1].tag}`).toBeGreaterThan(
        entries[i - 1].when,
      );
    }
  });

  it("strictly increases tag numbers (gaps allowed)", () => {
    for (let i = 1; i < entries.length; i++) {
      expect(number(entries[i].tag), entries[i].tag).toBeGreaterThan(number(entries[i - 1].tag));
    }
  });

  it("has a .sql and a snapshot for every entry", () => {
    for (const e of entries) {
      expect(existsSync(path.join(dir, `${e.tag}.sql`)), `${e.tag}.sql`).toBe(true);
      expect(existsSync(path.join(dir, "meta", `${e.tag.slice(0, 4)}_snapshot.json`)), `${e.tag} snapshot`).toBe(true);
    }
  });

  it("has no .sql or snapshot outside the journal", () => {
    const tags = new Set(entries.map((e) => e.tag));
    const numbers = new Set(entries.map((e) => e.tag.slice(0, 4)));
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      expect(tags.has(f.replace(/\.sql$/, "")), `stray ${f}`).toBe(true);
    }
    for (const f of readdirSync(path.join(dir, "meta")).filter((f) => f.endsWith("_snapshot.json"))) {
      expect(numbers.has(f.slice(0, 4)), `stray meta/${f}`).toBe(true);
    }
  });

  // An overwritten snapshot (drizzle-kit names a new snapshot after the journal's entry count) breaks the
  // chain: each snapshot's `prevId` must be the previous entry's `id`. 0018 predates this guard and is the
  // one known break; no new entry may be added to this list.
  const knownBreaks = new Set(["0018_share_links"]);
  it("chains each snapshot's prevId to the previous snapshot's id", () => {
    const read = (tag: string) =>
      JSON.parse(readFileSync(path.join(dir, "meta", `${tag.slice(0, 4)}_snapshot.json`), "utf8")) as { id: string; prevId: string };
    for (let i = 1; i < entries.length; i++) {
      if (knownBreaks.has(entries[i].tag)) continue;
      expect(read(entries[i].tag).prevId, `${entries[i].tag} prevId must be ${entries[i - 1].tag}'s id`).toBe(read(entries[i - 1].tag).id);
    }
  });
});
