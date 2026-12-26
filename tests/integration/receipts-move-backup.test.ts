// Story 21.6: reading the old app's backup in the browser. The same code runs here on a made-up backup.
import { zipSync } from "fflate";
import initSqlJs from "sql.js";
import { describe, expect, it } from "vitest";
import { NotABackup, openBackup, type SqlJs } from "@/data/receipts/move/backup";
import { matchPeople } from "@/data/receipts/move/match";
import { readEntry, zipEntries } from "@/data/receipts/move/zip";
import { jpeg, OLD, oldBackup, storyTables } from "../fixtures/old-backup";

const sqlJs = () => initSqlJs() as Promise<SqlJs>;
const open = (bytes: Uint8Array<ArrayBuffer>) => openBackup(new Blob([bytes]), sqlJs);

async function story(prefix = "") {
  const { tables, files } = storyTables();
  return open(await oldBackup(tables, files, prefix));
}

describe("the backup", () => {
  it("reads people, their receipts, trips and files, and what everyone shares", async () => {
    const backup = await story();
    const sam = backup.data.people.find((p) => p.id === OLD.sam.id)!;
    expect([sam.receipts.length, sam.trips.length, sam.usualTrips.length, sam.choices.length]).toEqual([6, 4, 1, 1]);
    expect(backup.data.shared.accounts).toHaveLength(3);
    expect(backup.data.shared.rates).toHaveLength(2);
    expect(backup.data.shared.church?.label).toBe("1 Steeple Road, Springfield");
    const file = sam.receipts.find((r) => r.id === "r-new")!.files[0]!;
    expect(file.has).toEqual({ original: jpeg(1).length, readable: jpeg(101).length, thumbnail: jpeg(201).length });
    expect(await backup.read(file.id, "original")).toEqual(jpeg(1));
    expect(sam.receipts.find((r) => r.id === "r-in-card")!.files[0]!.has).toEqual({ original: null, readable: null, thumbnail: null });
  });

  it("never reads passwords, tokens, share keys, sign-in attempts, report addresses or saved filters", async () => {
    const { data } = await story();
    expect(JSON.stringify(data)).not.toMatch(/secret|192\.0\.2\.1|password/i);
  });

  it("reads a backup that was unzipped and zipped again, one folder down", async () => {
    const backup = await story("receipts-backup/");
    expect(await backup.read("f-r-new", "original")).toEqual(jpeg(1));
  });

  it("says so when the file is something else", async () => {
    await expect(open(new TextEncoder().encode("not a zip at all, just words") as Uint8Array<ArrayBuffer>)).rejects.toThrow(NotABackup);
    await expect(open(zipSync({ "notes.txt": new Uint8Array(3) }) as Uint8Array<ArrayBuffer>)).rejects.toThrow(NotABackup);
    await expect(open(zipSync({ "app.db": new TextEncoder().encode("not a database, padded to more than a header") }) as Uint8Array<ArrayBuffer>)).rejects.toThrow(NotABackup);
  });

  it("matches people by email, and leaves out the rest", async () => {
    const { data } = await story();
    const portal = [{ id: "p1", name: "Sam", email: "SAM.shoebox@example.org", active: true }];
    expect(matchPeople(data.people, portal)).toEqual({ [OLD.sam.id]: "p1", [OLD.lee.id]: "" });
  });
});

describe("a large zip", () => {
  it("reads the zip64 records an archive past 65,535 files or 4 GB carries", async () => {
    const plain = zipSync({ "a.txt": new TextEncoder().encode("hello") }, { level: 0 });
    const v = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);
    const eocd = plain.length - 22;
    const length = v.getUint32(eocd + 12, true);
    const start = v.getUint32(eocd + 16, true);
    // The same directory, with its place and size moved to a zip64 record and all ones left behind.
    const record = new DataView(new ArrayBuffer(56));
    record.setUint32(0, 0x06064b50, true);
    record.setBigUint64(4, 44n, true);
    record.setBigUint64(32, 1n, true);
    record.setBigUint64(40, BigInt(length), true);
    record.setBigUint64(48, BigInt(start), true);
    const locator = new DataView(new ArrayBuffer(20));
    locator.setUint32(0, 0x07064b50, true);
    locator.setBigUint64(8, BigInt(eocd), true);
    const end = new DataView(plain.slice(eocd).buffer);
    end.setUint16(10, 0xffff, true);
    end.setUint32(12, 0xffffffff, true);
    end.setUint32(16, 0xffffffff, true);
    const blob = new Blob([plain.slice(0, eocd), record.buffer, locator.buffer, end.buffer as ArrayBuffer]);
    const entries = await zipEntries(blob);
    expect(entries.map((e) => e.name)).toEqual(["a.txt"]);
    expect(new TextDecoder().decode(await readEntry(blob, entries[0]!))).toBe("hello");
  });
});
