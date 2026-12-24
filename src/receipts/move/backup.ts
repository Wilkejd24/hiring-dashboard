/**
 * Opens a backup of the old receipt app in the browser (story 21.6): a zip with `app.db`, a SQLite database, and
 * `files/`. Only the columns named here are read: never a password, token, share key, sign-in attempt, report address
 * or saved filter. Client code.
 */
import { FILE_VARIANTS, type FileVariant, type OldData, type OldPerson, type OldReceipt } from "./wire";
import { NotAZip, readEntry, zipEntries, type ZipEntry } from "./zip";

/** The part of sql.js this uses. */
export type SqlValue = number | string | Uint8Array | null;
export type SqlDatabase = { exec(sql: string): { columns: string[]; values: SqlValue[][] }[]; close(): void };
export type SqlJs = { Database: new (data: Uint8Array) => SqlDatabase };

export class NotABackup extends Error {
  constructor(message = "This isn't a backup from the receipt app. Use the Backup button there and choose that file.") {
    super(message);
    this.name = "NotABackup";
  }
}

export type Backup = {
  data: OldData;
  /** The bytes of one copy of one file. */
  read(fileId: string, variant: FileVariant): Promise<Uint8Array<ArrayBuffer>>;
};

/** A value that is not a number where one belongs: large enough that the check names it, never a silent blank. */
const NOT_A_NUMBER = 1e300;

const text = (v: SqlValue | undefined) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const str = (v: SqlValue | undefined) => text(v) ?? "";
const num = (v: SqlValue | undefined) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NOT_A_NUMBER;
};
const json = (v: SqlValue | undefined): Record<string, unknown> | null => {
  try {
    const parsed: unknown = typeof v === "string" ? JSON.parse(v) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

type Row = Record<string, SqlValue>;

/** The named columns of a table; a column or table an older database lacks reads as null or empty. */
function reader(db: SqlDatabase) {
  const columnsOf = (table: string) => new Set((db.exec(`PRAGMA table_info(${table})`)[0]?.values ?? []).map((r) => String(r[1])));
  return {
    has: (table: string) => columnsOf(table).size > 0,
    rows(table: string, columns: string[]): Row[] {
      const there = columnsOf(table);
      if (!there.size) return [];
      const list = columns.map((c) => (there.has(c) ? c : `NULL AS ${c}`)).join(", ");
      const result = db.exec(`SELECT ${list} FROM ${table} ORDER BY rowid`)[0];
      return result ? result.values.map((values) => Object.fromEntries(result.columns.map((c, i) => [c, values[i] ?? null]))) : [];
    },
  };
}

function grouped(rows: Row[], key: string): (id: string) => Row[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const id = str(r[key]);
    const list = map.get(id);
    if (list) list.push(r);
    else map.set(id, [r]);
  }
  return (id) => map.get(id) ?? [];
}

const byPosition = (a: Row, b: Row) => (num(a.position) ?? 0) - (num(b.position) ?? 0);

const ends = (r: Row) => ({
  fromLabel: text(r.start_location),
  fromLat: num(r.start_lat),
  fromLon: num(r.start_lon),
  toLabel: text(r.end_location),
  toLat: num(r.end_lat),
  toLon: num(r.end_lon),
});

/** `has` says which copy of each file the zip holds; `path` gives the size under the backup's own folder. */
function readDatabase(db: SqlDatabase, sizeOf: (path: string | null) => number | null, remember: (fileId: string, variant: FileVariant, path: string) => void): OldData {
  const t = reader(db);
  if (!t.has("users") || !t.has("expenses") || !t.has("expense_files")) throw new NotABackup();

  const users = t.rows("users", ["id", "name", "email", "disabled_at"]);
  const settings = grouped(t.rows("settings", ["user_id", "display_name", "role_title", "home_label", "home_lat", "home_lon", "home_precision"]), "user_id");
  const expenses = grouped(
    t.rows("expenses", [
      "id", "user_id", "name", "vendor", "vendor_normalized", "date", "subtotal_cents", "tax_cents", "tip_cents", "total_cents", "currency", "payment_method", "card_last4",
      "purpose", "reimbursable", "status", "submitted_at", "reimbursed_at", "last_exported_at", "extraction_status", "field_confidence", "flags", "is_draft", "created_at", "updated_at",
    ]),
    "user_id",
  );
  const splits = grouped(t.rows("expense_allocations", ["expense_id", "account_id", "amount_cents", "note", "position"]), "expense_id");
  const lines = grouped(t.rows("expense_line_items", ["expense_id", "description", "qty", "amount_cents", "position"]), "expense_id");
  const files = grouped(t.rows("expense_files", ["id", "expense_id", "position", "kind", "original_path", "processed_path", "thumb_path", "mime", "page_count", "sha256", "created_at"]), "expense_id");
  const trips = grouped(
    t.rows("mileage_trips", ["id", "user_id", "date", "miles_x100", "round_trip", "description", "start_location", "end_location", "start_lat", "start_lon", "end_lat", "end_lon", "created_at"]),
    "user_id",
  );
  const usual = grouped(
    t.rows("frequent_trips", ["id", "user_id", "label", "miles_x100", "round_trip", "description", "start_location", "end_location", "start_lat", "start_lon", "end_lat", "end_lon"]),
    "user_id",
  );
  const choices = grouped(t.rows("account_choices", ["id", "user_id", "expense_id", "vendor_normalized", "suggested_account_id", "chosen_account_id", "created_at"]), "user_id");

  const receiptOf = (e: Row): OldReceipt => {
    const id = str(e.id);
    const flags = json(e.flags);
    return {
      id,
      name: str(e.name),
      vendor: str(e.vendor),
      vendorNormalized: str(e.vendor_normalized),
      date: text(e.date) || null,
      subtotalCents: num(e.subtotal_cents),
      taxCents: num(e.tax_cents),
      tipCents: num(e.tip_cents),
      totalCents: num(e.total_cents),
      currency: text(e.currency),
      paymentMethod: text(e.payment_method),
      cardLast4: text(e.card_last4),
      purpose: str(e.purpose),
      reimbursable: e.reimbursable === null ? true : Boolean(Number(e.reimbursable)),
      status: text(e.status) ?? "unsubmitted",
      submittedAt: text(e.submitted_at),
      reimbursedAt: text(e.reimbursed_at),
      exportedAt: text(e.last_exported_at),
      readingStatus: text(e.extraction_status),
      confidence: json(e.field_confidence),
      totalsDifferenceCents: flags?.totalsMismatch === true && typeof flags.totalsDiffCents === "number" ? flags.totalsDiffCents : null,
      draft: Boolean(Number(e.is_draft)),
      createdAt: text(e.created_at),
      updatedAt: text(e.updated_at),
      splits: splits(id).sort(byPosition).map((s) => ({ accountId: text(s.account_id), amountCents: num(s.amount_cents), note: text(s.note) })),
      lines: lines(id).sort(byPosition).map((l) => ({ description: str(l.description), quantity: num(l.qty), amountCents: num(l.amount_cents) })),
      files: files(id)
        .sort(byPosition)
        .map((f, i) => {
          const fileId = str(f.id);
          const paths: Record<FileVariant, string | null> = { original: text(f.original_path), readable: text(f.processed_path), thumbnail: text(f.thumb_path) };
          const has = { original: null, readable: null, thumbnail: null } as Record<FileVariant, number | null>;
          for (const variant of FILE_VARIANTS) {
            const path = paths[variant];
            has[variant] = sizeOf(path);
            if (path && has[variant] !== null) remember(fileId, variant, path);
          }
          return { id: fileId, position: num(f.position) ?? i, kind: str(f.kind), mime: str(f.mime), pages: num(f.page_count), sha256: text(f.sha256), createdAt: text(f.created_at), has };
        }),
    };
  };

  const personOf = (u: Row): OldPerson => {
    const id = str(u.id);
    const s = settings(id)[0];
    return {
      id,
      name: str(u.name) || str(s?.display_name),
      email: text(u.email),
      disabled: u.disabled_at !== null,
      settings: s
        ? { roleTitle: str(s.role_title), homeLabel: text(s.home_label), homeLat: num(s.home_lat), homeLon: num(s.home_lon), homePrecision: text(s.home_precision) }
        : null,
      receipts: expenses(id).map(receiptOf),
      trips: trips(id).map((r) => ({ id: str(r.id), date: str(r.date), miles: num(r.miles_x100) ?? 0, roundTrip: Boolean(Number(r.round_trip)), purpose: str(r.description), createdAt: text(r.created_at), ...ends(r) })),
      usualTrips: usual(id).map((r) => ({ id: str(r.id), label: str(r.label), miles: num(r.miles_x100) ?? 0, roundTrip: Boolean(Number(r.round_trip)), purpose: str(r.description), ...ends(r) })),
      choices: choices(id).map((c) => ({
        id: str(c.id),
        receiptId: text(c.expense_id),
        vendorNormalized: str(c.vendor_normalized),
        suggestedAccountId: text(c.suggested_account_id),
        chosenAccountId: str(c.chosen_account_id),
        createdAt: text(c.created_at),
      })),
    };
  };

  const church = t.rows("organizations", ["church_label", "church_lat", "church_lon"])[0];
  const churchLat = num(church?.church_lat);
  const churchLon = num(church?.church_lon);
  return {
    shared: {
      accounts: t.rows("accounts", ["id", "chart_year", "number", "name", "group_name", "sort", "archived_at", "created_at"]).map((a) => ({
        id: str(a.id),
        year: num(a.chart_year) ?? 0,
        number: str(a.number),
        name: str(a.name),
        group: text(a.group_name),
        sort: num(a.sort) ?? 0,
        archivedAt: text(a.archived_at),
        createdAt: text(a.created_at),
      })),
      rates: t.rows("mileage_rates", ["id", "effective_from", "effective_to", "rate_x10000"]).map((r) => ({ id: str(r.id), from: str(r.effective_from), to: text(r.effective_to), rate: num(r.rate_x10000) ?? 0 })),
      church: text(church?.church_label) && churchLat !== null && churchLon !== null ? { label: text(church!.church_label)!, lat: churchLat, lon: churchLon } : null,
    },
    people: users.map(personOf),
  };
}

export async function openBackup(file: Blob, sqlJs: () => Promise<SqlJs>): Promise<Backup> {
  let entries: ZipEntry[];
  try {
    entries = await zipEntries(file);
  } catch (error) {
    if (error instanceof NotAZip) throw new NotABackup(`${error.message} Choose the backup file from the receipt app.`);
    throw error;
  }
  // Someone who unzipped the backup and zipped the folder again puts everything one folder down.
  const database = entries
    .filter((e) => /(^|\/)app\.db$/.test(e.name) && !e.name.startsWith("__MACOSX/"))
    .sort((a, b) => a.name.length - b.name.length)[0];
  if (!database) throw new NotABackup();
  const root = database.name.slice(0, -"app.db".length);
  const byName = new Map(entries.map((e) => [e.name, e]));

  const bytes = await readEntry(file, database);
  // The copy is complete on its own, but says it was written with a log beside it, which the browser cannot open.
  if (bytes.byteLength > 20 && bytes[18] === 2) bytes.set([1, 1], 18);
  const SQL = await sqlJs();
  const paths = new Map<string, ZipEntry>();
  let data: OldData;
  const db = new SQL.Database(bytes);
  try {
    data = readDatabase(
      db,
      (path) => (path ? (byName.get(root + path.replace(/\\/g, "/"))?.size ?? null) : null),
      (fileId, variant, path) => paths.set(`${fileId}\n${variant}`, byName.get(root + path.replace(/\\/g, "/"))!),
    );
  } catch (error) {
    if (error instanceof NotABackup) throw error;
    throw new NotABackup("The database in this backup can't be read. Make a new backup and try that one.");
  } finally {
    db.close();
  }

  return {
    data,
    async read(fileId, variant) {
      const entry = paths.get(`${fileId}\n${variant}`);
      if (!entry) throw new NotABackup("A file the check found is no longer in this backup.");
      return readEntry(file, entry);
    },
  };
}
