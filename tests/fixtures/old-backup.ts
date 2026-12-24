/**
 * A made-up backup of the old receipt app (story 21.6): `app.db` in the old app's own tables (as its migrations leave
 * them) and `files/`, zipped. Every person, shop, place, amount and file is made up.
 */
import { createHash } from "node:crypto";
import { zipSync, type Zippable } from "fflate";
import initSqlJs from "sql.js";

const id = "`id` text PRIMARY KEY NOT NULL";
const now = "`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL";

export const OLD_SCHEMA = `
CREATE TABLE users (${id}, name text DEFAULT '' NOT NULL, ${now}, org_id text DEFAULT 'default-org' NOT NULL, email text, password_hash text, role text DEFAULT 'user' NOT NULL, disabled_at text, session_version integer DEFAULT 0 NOT NULL);
CREATE TABLE user_tokens (${id}, org_id text NOT NULL, kind text NOT NULL, email text, role text DEFAULT 'user' NOT NULL, user_id text, token_hash text NOT NULL, created_by text NOT NULL, expires_at text NOT NULL, used_at text, ${now});
CREATE TABLE organizations (${id}, name text DEFAULT 'My organization' NOT NULL, mileage_rate_checked_at text, mileage_check_months integer DEFAULT 1 NOT NULL, ${now}, church_label text, church_lat real, church_lon real);
CREATE TABLE settings (user_id text PRIMARY KEY NOT NULL, display_name text DEFAULT '' NOT NULL, default_reimbursable integer DEFAULT true NOT NULL, role_title text DEFAULT '' NOT NULL, mileage_rate_checked_at text, mileage_check_months integer DEFAULT 1 NOT NULL, last_backup_at text, tour_done_at text, home_label text, home_lat real, home_lon real, share_key_hash text, report_emails text DEFAULT '' NOT NULL, home_precision text);
CREATE TABLE accounts (${id}, user_id text NOT NULL, number text NOT NULL, name text NOT NULL, group_name text, sort integer DEFAULT 0 NOT NULL, archived_at text, ${now}, chart_year integer DEFAULT 0 NOT NULL, org_id text DEFAULT 'default-org' NOT NULL);
CREATE TABLE expenses (${id}, user_id text NOT NULL, name text DEFAULT '' NOT NULL, vendor text DEFAULT '' NOT NULL, vendor_normalized text DEFAULT '' NOT NULL, date text, subtotal_cents integer, tax_cents integer, tip_cents integer, total_cents integer, currency text DEFAULT 'USD' NOT NULL, payment_method text, card_last4 text, purpose text DEFAULT '' NOT NULL, reimbursable integer DEFAULT true NOT NULL, status text DEFAULT 'unsubmitted' NOT NULL, submitted_at text, reimbursed_at text, last_exported_at text, extraction_status text DEFAULT 'skipped' NOT NULL, field_confidence text, flags text, is_draft integer DEFAULT true NOT NULL, ${now}, updated_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL);
CREATE TABLE expense_allocations (${id}, expense_id text NOT NULL, account_id text, amount_cents integer, note text, position integer DEFAULT 0 NOT NULL);
CREATE TABLE expense_line_items (${id}, expense_id text NOT NULL, description text DEFAULT '' NOT NULL, qty real, amount_cents integer, position integer DEFAULT 0 NOT NULL);
CREATE TABLE expense_files (${id}, expense_id text NOT NULL, position integer DEFAULT 0 NOT NULL, kind text NOT NULL, original_path text NOT NULL, processed_path text, thumb_path text, mime text NOT NULL, page_count integer, sha256 text, ${now});
CREATE TABLE extractions (${id}, expense_id text NOT NULL, model text NOT NULL, raw_json text, error text, attempts integer DEFAULT 1 NOT NULL, duration_ms integer, ${now});
CREATE TABLE account_choices (${id}, user_id text NOT NULL, expense_id text, vendor_normalized text NOT NULL, suggested_account_id text, chosen_account_id text NOT NULL, accepted integer NOT NULL, ${now});
CREATE TABLE saved_filters (${id}, user_id text NOT NULL, name text NOT NULL, query text NOT NULL, ${now});
CREATE TABLE export_batches (${id}, user_id text NOT NULL, kind text NOT NULL, filter_description text, expense_count integer DEFAULT 0 NOT NULL, ${now});
CREATE TABLE mileage_trips (${id}, user_id text NOT NULL, date text NOT NULL, miles_x100 integer NOT NULL, round_trip integer DEFAULT false NOT NULL, description text DEFAULT '' NOT NULL, start_location text, end_location text, ${now}, start_lat real, start_lon real, end_lat real, end_lon real);
CREATE TABLE frequent_trips (${id}, user_id text NOT NULL, label text NOT NULL, miles_x100 integer NOT NULL, round_trip integer DEFAULT false NOT NULL, description text DEFAULT '' NOT NULL, start_location text, end_location text, start_lat real, start_lon real, end_lat real, end_lon real);
CREATE TABLE mileage_rates (${id}, user_id text NOT NULL, effective_from text NOT NULL, effective_to text, rate_x10000 integer NOT NULL, org_id text DEFAULT 'default-org' NOT NULL);
CREATE TABLE login_attempts (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, ip text NOT NULL, at integer NOT NULL);
`;

type Value = string | number | null;
export type Row = Record<string, Value>;
export type OldTables = Record<string, Row[]>;

export type FixtureFile = { id: string; receipt: string; kind?: "image" | "pdf"; original: Uint8Array | null; processed?: Uint8Array | null; thumb?: Uint8Array | null; mime?: string; ext?: string; sha256?: string };

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** The rows and the zip's files for one receipt file, laid out as the old app stores them. */
export function fileRows(user: string, f: FixtureFile): { row: Row; files: Record<string, Uint8Array> } {
  const dir = `files/${user}/${f.receipt}/${f.id}`;
  const kind = f.kind ?? "image";
  const ext = f.ext ?? (kind === "pdf" ? "pdf" : "jpg");
  const files: Record<string, Uint8Array> = {};
  if (f.original) files[`${dir}/original.${ext}`] = f.original;
  const processed = f.processed === undefined ? null : f.processed;
  const processedName = kind === "pdf" ? "page-1.jpg" : "processed.jpg";
  if (processed) files[`${dir}/${processedName}`] = processed;
  if (f.thumb) files[`${dir}/thumb.jpg`] = f.thumb;
  return {
    row: {
      id: f.id,
      expense_id: f.receipt,
      kind,
      original_path: `${dir}/original.${ext}`,
      processed_path: `${dir}/${processedName}`,
      thumb_path: `${dir}/thumb.jpg`,
      mime: f.mime ?? (kind === "pdf" ? "application/pdf" : "image/jpeg"),
      page_count: 1,
      sha256: f.sha256 ?? (f.original ? sha(f.original) : "0".repeat(64)),
      created_at: "2026-12-01T12:00:00.000Z",
    },
    files,
  };
}

export async function oldDatabase(tables: OldTables, locate?: { locateFile: (name: string) => string }): Promise<Uint8Array> {
  const SQL = await initSqlJs(locate);
  const db = new SQL.Database();
  db.run(OLD_SCHEMA);
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      const keys = Object.keys(row);
      db.run(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, keys.map((k) => row[k]!));
    }
  }
  const bytes = db.export();
  db.close();
  // The old app keeps its database in write-ahead mode, and its backup copy says so.
  bytes.set([2, 2], 18);
  return bytes;
}

export async function oldBackup(tables: OldTables, files: Record<string, Uint8Array>, prefix = ""): Promise<Uint8Array<ArrayBuffer>> {
  const zip: Zippable = { [`${prefix}app.db`]: await oldDatabase(tables), [`${prefix}BACKUP-INFO.txt`]: new TextEncoder().encode("Receipts & Mileage backup\n") };
  for (const [name, bytes] of Object.entries(files)) zip[prefix + name] = bytes;
  return zipSync(zip, { level: 1 }) as Uint8Array<ArrayBuffer>;
}

// --- The story's own backup -------------------------------------------------

/** A real, tiny JPEG (8 by 8, grey); a second byte run makes each copy differ. */
const JPEG_BYTES = Uint8Array.from(
  Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64"),
);
export const jpeg = (mark: number) => new Uint8Array([...JPEG_BYTES, mark]);
/** A file that begins as a HEIC photo does. */
export const HEIC = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0, ...new TextEncoder().encode("made up")]);
export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

export const OLD = {
  /** In the portal, matched by email. */
  sam: { id: "me", name: "Sam Shoebox", email: "sam.shoebox@example.org" },
  /** Not in the portal at first. */
  lee: { id: "u-lee", name: "Lee Later", email: "lee.later@example.org" },
};

const at = (day: string, time = "18:00") => `${day}T${time}:00.000Z`;

const expense = (user: string, rid: string, over: Row): Row => ({
  id: rid,
  user_id: user,
  name: "",
  vendor: "Paper Lantern Supply",
  vendor_normalized: "paper lantern supply",
  date: "2026-12-08",
  total_cents: 4210,
  reimbursable: 1,
  status: "unsubmitted",
  extraction_status: "ok",
  is_draft: 0,
  created_at: at("2026-12-08"),
  updated_at: at("2026-12-08"),
  ...over,
});

const oldTrip = (user: string, tid: string, over: Row): Row => ({
  id: tid,
  user_id: user,
  date: "2026-12-03",
  miles_x100: 1070,
  round_trip: 1,
  description: "Hospital visit",
  start_location: "Church",
  end_location: "Maple Diner, 10 Oak Avenue",
  start_lat: 39.7,
  start_lon: -89.7,
  end_lat: 39.8,
  end_lon: -89.6,
  created_at: at("2026-12-03"),
  ...over,
});

/**
 * Every state, a split, a HEIC, a PDF, a missing file, trips on both sides of the cut-off and near midnight, two people
 * and a chart that clashes with the portal's "5120 Office supplies". `later` adds what was entered after the first run.
 */
export function storyTables(options: { later?: boolean } = {}): { tables: OldTables; files: Record<string, Uint8Array> } {
  const { sam, lee } = OLD;
  const files: Record<string, Uint8Array> = {};
  const fileList: Row[] = [];
  const add = (user: string, f: FixtureFile, position = 0) => {
    const made = fileRows(user, f);
    fileList.push({ ...made.row, position });
    Object.assign(files, made.files);
  };
  const photo = (user: string, receipt: string, n: number) => add(user, { id: `f-${receipt}`, receipt, original: jpeg(n), processed: jpeg(n + 100), thumb: jpeg(n + 200) });

  const expenses: Row[] = [
    expense(sam.id, "r-new", {}),
    expense(sam.id, "r-draft", { vendor: "Blue Kettle Cafe", vendor_normalized: "blue kettle cafe", total_cents: 1800, is_draft: 1, extraction_status: "pending" }),
    expense(sam.id, "r-in-own", { total_cents: 2000, status: "submitted", submitted_at: at("2026-12-10", "15:00") }),
    // The evening of the 10th in church time: the same hand-in.
    expense(sam.id, "r-in-card", { total_cents: 3000, reimbursable: 0, status: "submitted", submitted_at: at("2026-12-11", "03:00") }),
    expense(sam.id, "r-paid", { total_cents: 5000, status: "reimbursed", submitted_at: at("2026-11-02"), reimbursed_at: at("2026-11-09"), date: "2026-11-01" }),
    expense(sam.id, "r-done", { total_cents: 6000, reimbursable: 0, status: "reimbursed", reimbursed_at: at("2025-03-09"), date: "2025-03-01" }),
    expense(lee.id, "r-lee", { total_cents: 999 }),
  ];
  photo(sam.id, "r-new", 1);
  add(sam.id, { id: "f-r-draft", receipt: "r-draft", original: HEIC, processed: jpeg(101), thumb: jpeg(201), mime: "image/heic", ext: "heic" });
  add(sam.id, { id: "f-r-in-own", receipt: "r-in-own", kind: "pdf", original: PDF, processed: jpeg(102), thumb: jpeg(202) });
  // Recorded by the old app, but not in the backup.
  add(sam.id, { id: "f-r-in-card", receipt: "r-in-card", original: null });
  photo(sam.id, "r-paid", 4);
  photo(sam.id, "r-done", 5);
  photo(lee.id, "r-lee", 6);

  const trips: Row[] = [
    oldTrip(sam.id, "t-early", {}),
    oldTrip(sam.id, "t-midnight-in", { miles_x100: 500, round_trip: 0, created_at: "2026-12-25T05:59:00.000Z", date: "2026-12-24" }),
    oldTrip(sam.id, "t-midnight-out", { miles_x100: 300, round_trip: 0, created_at: "2026-12-25T06:00:00.000Z", date: "2026-12-24" }),
    oldTrip(sam.id, "t-home", { start_location: "5 Elm Court, Springfield", end_location: "Home", miles_x100: 200, round_trip: 0, date: "2025-06-01", created_at: at("2025-06-01") }),
    oldTrip(lee.id, "t-lee", {}),
  ];

  if (options.later) {
    expenses.push(expense(sam.id, "r-later", { total_cents: 1234, date: "2026-12-26", created_at: at("2026-12-26") }));
    photo(sam.id, "r-later", 7);
    trips.push(oldTrip(sam.id, "t-later", { date: "2026-12-27", created_at: at("2026-12-27"), miles_x100: 400 }));
  }

  return {
    files,
    tables: {
      users: [
        { id: sam.id, name: sam.name, email: sam.email, password_hash: "secret-hash", role: "admin" },
        { id: lee.id, name: lee.name, email: lee.email, password_hash: "secret-hash", role: "user" },
      ],
      user_tokens: [{ id: "tok", org_id: "default-org", kind: "invite", token_hash: "secret-token", created_by: sam.id, expires_at: at("2027-01-01") }],
      login_attempts: [{ id: 1, ip: "192.0.2.1", at: 1 }],
      saved_filters: [{ id: "sf", user_id: sam.id, name: "secret filter", query: "{}" }],
      organizations: [{ id: "default-org", church_label: "1 Steeple Road, Springfield", church_lat: 39.7, church_lon: -89.7 }],
      settings: [
        {
          user_id: sam.id,
          role_title: "Youth Leader",
          home_label: "5 Elm Court, Springfield",
          home_lat: 39.1,
          home_lon: -89.1,
          home_precision: "address",
          share_key_hash: "secret-share-key",
          report_emails: "secret-report@example.org",
        },
        { user_id: lee.id, home_label: "Springfield, IL", home_lat: 39.8, home_lon: -89.65 },
      ],
      accounts: [
        { id: "a-office", user_id: sam.id, chart_year: 2026, number: "5120", name: "Office and paper", group_name: "Office" },
        { id: "a-food", user_id: sam.id, chart_year: 2026, number: "5600", name: "Hospitality", group_name: "Hospitality" },
        { id: "a-old", user_id: sam.id, chart_year: 2025, number: "5120", name: "Office supplies", archived_at: at("2026-01-01") },
      ],
      mileage_rates: [
        { id: "m-2025", user_id: sam.id, effective_from: "2025-01-01", effective_to: "2025-12-31", rate_x10000: 6700 },
        { id: "m-2026", user_id: sam.id, effective_from: "2026-01-01", effective_to: null, rate_x10000: 7000 },
      ],
      expenses,
      expense_allocations: [
        { id: "al-1", expense_id: "r-new", account_id: "a-office", position: 0 },
        { id: "al-2", expense_id: "r-in-own", account_id: "a-office", amount_cents: 1500, position: 0 },
        { id: "al-3", expense_id: "r-in-own", account_id: "a-food", amount_cents: 500, position: 1 },
        { id: "al-4", expense_id: "r-done", account_id: "a-old", position: 0 },
        { id: "al-5", expense_id: "r-lee", account_id: "a-food", position: 0 },
      ],
      expense_line_items: [{ id: "li-1", expense_id: "r-new", description: "Paper, 10 pack", qty: 1, amount_cents: 4210, position: 0 }],
      expense_files: fileList,
      account_choices: [{ id: "c-1", user_id: sam.id, expense_id: "r-new", vendor_normalized: "paper lantern supply", chosen_account_id: "a-office", accepted: 0, created_at: at("2026-12-08") }],
      mileage_trips: trips,
      frequent_trips: [{ id: "u-1", user_id: sam.id, label: "Hospital run", miles_x100: 1070, round_trip: 1, start_location: "Home", end_location: "Maple Diner, 10 Oak Avenue" }],
    },
  };
}
