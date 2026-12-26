// What the migration runner refuses before it touches a database.

import { describe, expect, it } from "vitest";
import { checkHistory, MigrationError, migrationUrl, redact, type RepoMigration } from "@/data/platform/migrations";
import { REPO_MIGRATIONS, runner, cli, repo } from "./migration-runner-setup";

describe("history check", () => {
  const rowsFor = (ms: RepoMigration[]) => ms.map((m, i) => ({ id: i + 1, hash: m.hash, created_at: String(m.when) }));

  it("an empty history leaves everything pending", () => {
    expect(checkHistory([], repo)).toEqual({ ok: true, applied: [], pending: repo });
  });

  it("refuses a journal whose when goes backwards", () => {
    const swapped = [repo[0], { ...repo[1], when: repo[0].when - 1 }];
    const result = checkHistory(rowsFor([repo[0]]), swapped);
    expect(result.ok).toBe(false);
  });
});

describe("connection rules (INV-10)", () => {
  it("refuses a Neon pooler host before connecting", async () => {
    const url = "postgres://u:p@ep-summer-morning-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
    expect(() => migrationUrl(url)).toThrow(MigrationError);
    const { promise } = runner(REPO_MIGRATIONS, { url });
    await expect(promise).rejects.toThrow(/pooled/);
  });

  it.each([
    ["require"],
    ["verify-ca"],
    ["prefer"],
    ["disable"],
    ["no-verify"],
    ["some-unknown-mode"],
  ])("upgrades sslmode=%s to verify-full off this machine", (mode) => {
    const url = migrationUrl(`postgres://u:p@ep-summer-morning-123.us-east-2.aws.neon.tech/neondb?sslmode=${mode}`);
    expect(new URL(url).searchParams.get("sslmode")).toBe("verify-full");
  });

  it("adds verify-full when sslmode is missing, and leaves local URLs alone", () => {
    expect(new URL(migrationUrl("postgres://u:p@db.example.org/x")).searchParams.get("sslmode")).toBe("verify-full");
    expect(migrationUrl("postgres://u:p@localhost:5432/x?sslmode=disable")).toBe("postgres://u:p@localhost:5432/x?sslmode=disable");
  });

  it("refuses --init on a remote host", async () => {
    const { promise } = runner(REPO_MIGRATIONS, { url: "postgres://u:p@db.example.org/x", init: true });
    await expect(promise).rejects.toThrow(/--init is for fresh local databases only/);
  });

  it("an empty DATABASE_URL fails", async () => {
    const result = await cli(["--check-only"], "");
    expect(result.code).toBe(1);
    expect(result.output).toContain("DATABASE_URL is not set");
  });

  it("redacts the URL, user and password", () => {
    const url = "postgres://someone:s3cr%40t@db.example.org/x";
    expect(redact(`failed for user "someone" with s3cr@t at ${url}`, url)).toBe('failed for user "***" with *** at ***');
  });
});
