// The CI job that runs the migrations (.github/workflows/deploy-preview.yml).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { run } from "./migration-runner-setup";

describe("CI wiring (.github/workflows/deploy-preview.yml)", () => {
  type Step = { name?: string; if?: string; run?: string; uses?: string; env?: Record<string, string> };
  type Job = { needs?: string | string[]; environment?: string; "timeout-minutes"?: number; env?: Record<string, string>; strategy?: { matrix: { part: number[] }; "fail-fast"?: boolean }; steps: Step[] };
  const workflow = parse(readFileSync(".github/workflows/deploy-preview.yml", "utf8")) as {
    concurrency: { "cancel-in-progress": boolean };
    jobs: Record<string, Job>;
  };
  const { migrate, deploy, test, check } = workflow.jobs;
  const needs = (job: Job) => [job.needs ?? []].flat();
  const hasSecret = (value: unknown) => JSON.stringify(value ?? {}).includes("NEON_MIGRATE_DATABASE_URL");

  it("runs migrate after check and test, and deploy only after migrate", () => {
    expect(needs(migrate)).toEqual(expect.arrayContaining(["check", "test"]));
    expect(needs(deploy)).toContain("migrate");
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
  });

  it("checks types and lint, and runs every part of the tests", () => {
    expect(check.steps.map((s) => s.run)).toEqual(expect.arrayContaining(["npm run typecheck", "npm run lint"]));
    const parts = test.strategy?.matrix.part ?? [];
    expect(parts).toEqual(parts.map((_, i) => i + 1));
    expect(test.steps.map((s) => s.run)).toContain(`npm test -- --shard=\${{ matrix.part }}/${parts.length}`);
  });

  it("migrate runs in the preview environment, apply on, with a timeout", () => {
    expect(migrate.environment).toBe("preview");
    expect(migrate["timeout-minutes"]).toBe(10);
    expect(migrate.env?.MIGRATE_APPLY).toBe("true");
    expect(hasSecret(migrate.env)).toBe(false);
  });

  it("off main, it stops before any step that has the database URL", () => {
    const guard = migrate.steps.findIndex((s) => s.if === "github.ref != 'refs/heads/main'" && /exit 1/.test(s.run ?? ""));
    const firstWithUrl = migrate.steps.findIndex((s) => hasSecret(s));
    expect(guard).toBe(0);
    expect(firstWithUrl).toBeGreaterThan(guard);
  });

  it("only the migrate job has the Neon URL", () => {
    expect(hasSecret(check)).toBe(false);
    expect(hasSecret(test)).toBe(false);
    expect(hasSecret(deploy)).toBe(false);
  });

  it("runs the checked runner, check-only unless MIGRATE_APPLY is true", () => {
    const step = migrate.steps.find((s) => s.name === "Migrate") as Step;
    expect(step.run).toContain("npm run db:migrate -- --check-only");
    expect(step.run).toMatch(/MIGRATE_APPLY.*= "true"/);
    expect(step.run).not.toContain("--init");
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts["db:migrate"]).toBe("node scripts/migrate.ts");
  });

  it("no secret: the step fails naming NEON_MIGRATE_DATABASE_URL", async () => {
    const step = migrate.steps.find((s) => s.name === "Database secret present") as Step;
    const result = await run("bash", ["-e", "-c", step.run as string], { env: { ...process.env, DATABASE_URL: "" } }).then(
      (r) => ({ code: 0, output: r.stdout }),
      (e: { code: number; stdout: string }) => ({ code: e.code, output: e.stdout }),
    );
    expect(result.code).toBe(1);
    expect(result.output).toContain("NEON_MIGRATE_DATABASE_URL");
  });
});
