import { DrizzleQueryError } from "drizzle-orm/errors";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { confirmImport } from "@/data/access/import-confirm";
import { IMPORT_FAILED_MESSAGE } from "@/data/access/import";
import { errorFields, guardLogArg, installLogGuard, isLogGuarded } from "@/data/core/log";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, openRole, ownerDb, resetDatabase } from "./helpers";

/**
 * AD-15, INV-10 (launch check item 9): a log line names an error by its kind
 * and code only, never its message, which for a failed query carries the
 * query's parameters (names, emails, file names).
 */

describe("errorFields", () => {
  it("an error: its name only", () => {
    expect(errorFields(new TypeError("Sam Rivera sam@example.org"))).toEqual({ error: "TypeError" });
  });

  it("Drizzle's query error, which leaves name at Error: DrizzleQueryError by instanceof, so minified class names don't matter", () => {
    expect(errorFields(new DrizzleQueryError("insert into person", ["Sam Rivera", "sam@example.org"]))).toEqual({ error: "DrizzleQueryError" });
    // A DrizzleQueryError from another bundled copy of drizzle-orm (Next.js instrumentation): same fields.
    const otherCopy = Object.assign(new Error("Failed query: x\nparams: Sam Rivera"), { query: "x", params: ["Sam Rivera"] });
    expect(errorFields(otherCopy)).toEqual({ error: "DrizzleQueryError" });
    class SomeOtherError extends Error {}
    expect(errorFields(new SomeOtherError("Sam Rivera"))).toEqual({ error: "Error" });
  });

  it("a database error: name and Postgres code, from the error or its cause", () => {
    const pgError = Object.assign(new Error('duplicate key value (email)=(sam@example.org)'), { code: "23505" });
    expect(errorFields(pgError)).toEqual({ error: "Error", code: "23505" });
    expect(errorFields(new Error("Failed query", { cause: pgError }))).toEqual({ error: "Error", code: "23505" });
  });

  it("a code that is not a plain code is dropped", () => {
    expect(errorFields(Object.assign(new Error("x"), { code: "sam@example.org" }))).toEqual({ error: "Error" });
    expect(errorFields(Object.assign(new Error("x"), { code: 42 }))).toEqual({ error: "Error" });
  });

  it("not an error: its type only", () => {
    expect(errorFields("Sam Rivera")).toEqual({ error: "string" });
    expect(errorFields({ message: "sam@example.org" })).toEqual({ error: "object" });
    expect(errorFields(null)).toEqual({ error: "null" });
    expect(errorFields(undefined)).toEqual({ error: "undefined" });
  });
});

describe("an import save query error leaks no name or email (AD-15)", () => {
  const NAME = "Quentin Lockwood";
  const EMAIL = "quentin.lockwood@example.org";
  let log: MockInstance<typeof console.error>;

  beforeEach(async () => {
    await resetDatabase();
    // Test-only trigger, as the owner: the person insert fails with the row's values in the message.
    await ownerDb().execute(sql`create or replace function test_fail_person() returns trigger language plpgsql as $$
      begin raise exception 'refused person % <%>', new.name, new.email; end $$`);
    await ownerDb().execute(sql`create trigger test_fail_person before insert on person for each row execute function test_fail_person()`);
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(async () => {
    log.mockRestore();
    await ownerDb().execute(sql`drop trigger if exists test_fail_person on person`);
    await ownerDb().execute(sql`drop function if exists test_fail_person()`);
  });

  it("the answer is unchanged and the log has the error's kind, not the row", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const role = await openRole(hm);
    const csv = { text: `name,email address\n${NAME},${EMAIL}\n`, name: "export.csv" };
    const result = await confirmImport(hm, role.id, { csv, choices: "{}", assignments: "{}", zip: null });
    expect(result).toEqual({ ok: false, error: { code: "save_failed", message: IMPORT_FAILED_MESSAGE } });

    const lines = log.mock.calls.filter((c) => c[0] === "import failed");
    expect(lines).toHaveLength(1);
    expect(lines[0][1]).toEqual({ error: "DrizzleQueryError", code: "P0001" });
    const everything = JSON.stringify(log.mock.calls);
    expect(everything).not.toContain("Quentin");
    expect(everything).not.toContain("Lockwood");
    expect(everything).not.toContain(EMAIL);
  });
});

/** Every `console.*(...)` call in the app's source, with its argument text. */
function consoleCalls(file: string): { line: number; args: string }[] {
  const text = readFileSync(file, "utf8");
  const calls: { line: number; args: string }[] = [];
  for (const match of text.matchAll(/console\.(error|warn|log|info|debug)\s*\(/g)) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "(") depth += 1;
      else if (text[i] === ")") depth -= 1;
      i += 1;
    }
    calls.push({ line: text.slice(0, match.index).split("\n").length, args: text.slice(start, i - 1) });
  }
  return calls;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** What a log call may not pass: a message, a stack, a stringified value, or an error object itself. */
function leaks(args: string): string | null {
  const rest = args.replace(/errorFields\([^()]*\)/g, "errorFields()");
  if (/\.(message|stack)\b/.test(rest)) return ".message or .stack";
  if (/\bString\(|\bJSON\.stringify\(|\.toString\(/.test(rest)) return "a stringified value";
  if (/\b(error|err|e|cause|reason)\b(?!\s*:)/.test(rest)) return "an error object (use errorFields)";
  return null;
}

describe("source scan: no log line passes an error's message or the error itself", () => {
  it("the scan catches the old patterns", () => {
    expect(leaks(`"x", { error: error instanceof Error ? error.message : String(error) }`)).not.toBeNull();
    expect(leaks(`"hiring action failed", error`)).not.toBeNull();
    expect(leaks(`"x", e`)).not.toBeNull();
    expect(leaks(`"x", { error: errorFields(error).error, detail: err }`)).not.toBeNull();
    expect(leaks(`"x", { action: event.action, ...errorFields(error) }`)).toBeNull();
    expect(leaks(`"x", { status: response.status }`)).toBeNull();
  });

  it("data/, app/, components/ and worker.ts log errors only through errorFields", () => {
    const files = [...sourceFiles("data"), ...sourceFiles("app"), ...sourceFiles("components"), "worker.ts"];
    const found = files.flatMap((file) => consoleCalls(file).map((c) => ({ where: `${file}:${c.line}`, why: leaks(c.args) })));
    expect(found.length).toBeGreaterThan(15);
    expect(found.filter((f) => f.why)).toEqual([]);
  });
});

describe("the log guard: errors Next.js logs itself carry no applicant data (item 9)", () => {
  const TERM = "Zebulonquist";
  const EMAIL = "zeb.leak-check@example.org";

  /** A real failed query, the way a page's search or lookup fails: values in the query, the message and the cause. */
  async function failedQuery(): Promise<unknown> {
    try {
      await getDb().execute(sql`select id from person where name ilike ${"%" + TERM + "%"} and id = ${EMAIL}::uuid`);
    } catch (error) {
      return error;
    }
    throw new Error("the query did not fail");
  }

  function fakeConsole() {
    const lines: unknown[][] = [];
    const target = {
      error: (...args: unknown[]) => lines.push(args),
      warn: (...args: unknown[]) => lines.push(args),
      log: (...args: unknown[]) => lines.push(args),
    };
    return { target, lines, printed: () => lines.map((l) => l.map((a) => (typeof a === "string" ? a : inspect(a, { depth: 10 }))).join(" ")).join("\n") };
  }

  it("the unguarded error really does hold the term and the address (control)", async () => {
    const error = await failedQuery();
    const raw = inspect(error, { depth: 10 });
    expect(raw).toContain(TERM);
    expect(raw).toContain(EMAIL);
  });

  it("console.error(error), as Next.js calls it, logs only kind, code and digest", async () => {
    const error = Object.assign((await failedQuery()) as Error, { digest: "2345678901" });
    const { target, lines, printed } = fakeConsole();
    installLogGuard(target);
    target.error(error);
    target.error("⨯", error);
    target.warn({ where: "render", error });
    expect(lines[0]).toEqual([{ error: "DrizzleQueryError", code: "22P02", digest: "2345678901" }]);
    expect(printed()).not.toContain(TERM);
    expect(printed()).not.toContain(EMAIL);
    expect(printed()).not.toContain("zeb.leak-check");
  });

  it("query text left in a string is cut; other lines pass unchanged", () => {
    const { target, lines } = fakeConsole();
    installLogGuard(target);
    target.error(`Error: Failed query: select 1\nparams: ${TERM},${EMAIL}`);
    target.log("import.file_failed", { error: "TypeError" });
    expect(lines[0]).toEqual(["Error: Failed query: [removed]"]);
    expect(lines[1]).toEqual(["import.file_failed", { error: "TypeError" }]);
    expect(guardLogArg(42)).toBe(42);
  });

  it("installs once: a second install does not wrap twice", () => {
    const { target, lines } = fakeConsole();
    installLogGuard(target);
    const first = target.error;
    installLogGuard(target);
    expect(target.error).toBe(first);
    expect(isLogGuarded(target)).toBe(true);
    target.error(new TypeError(EMAIL));
    expect(lines).toEqual([[{ error: "TypeError" }]]);
  });
});
