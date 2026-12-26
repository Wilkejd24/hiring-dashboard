import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/**
 * The module-direction rule (AD-4, spine): pages never import the database,
 * a schema or audit; domain modules never import the data access layer.
 * Lints in-memory code as if it lived at the given path.
 */
const eslint = new ESLint({ cwd: process.cwd() });

async function restrictedImports(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports").map((m) => m.message);
}

describe("module direction lint rule", () => {
  const page = "app/(staff)/roles/[roleId]/lint-probe.tsx";

  it.each([
    ['import { role } from "@/data/hiring/schema";'],
    ['import { role } from "../../../../data/hiring/schema";'],
    ['import { person } from "@/data/core/schema";'],
    ['import { getDb } from "@/data/platform/db";'],
    ['import { recordAuditEvent } from "@/data/core/audit";'],
    ['import { message } from "@/data/comms/schema";'],
  ])("a page may not: %s", async (line) => {
    expect(await restrictedImports(page, `${line}\nexport const x = 1;\n`)).toHaveLength(1);
  });

  it("a page may import the data access layer and pure hiring helpers", async () => {
    const code = [
      'import { listRoles } from "@/data/access/roles";',
      'import { roleStatusLabel } from "@/data/hiring/model";',
      'import { stageLabelText } from "@/data/hiring/setup-definition";',
      "export const x = [listRoles, roleStatusLabel, stageLabelText];",
    ].join("\n");
    expect(await restrictedImports(page, code)).toEqual([]);
  });

  it.each([
    ['import { withAccess } from "@/data/access";'],
    ['import { listRoles } from "@/data/access/roles";'],
    ['import { listRoles } from "../access/roles";'],
  ])("data/hiring may not: %s", async (line) => {
    expect(await restrictedImports("data/hiring/lint-probe.ts", `${line}\nexport const x = 1;\n`)).toHaveLength(1);
  });

  it.each([['import { withAccess } from "@/data/access";'], ['import { sendMessage } from "../access/messages";']])(
    "data/comms may not: %s",
    async (line) => {
      expect(await restrictedImports("data/comms/lint-probe.ts", `${line}\nexport const x = 1;\n`)).toHaveLength(1);
    },
  );

  it.each([
    ["app/(staff)/roles/[roleId]/lint-probe.tsx"],
    ["data/access/lint-probe.ts"],
    ["data/hiring/lint-probe.ts"],
    ["data/platform/lint-probe.ts"],
  ])("AD-32: only data/platform/ai.ts may import the Anthropic SDK, not %s", async (filePath) => {
    for (const line of ['import Anthropic from "@anthropic-ai/sdk";', 'import { BetaMessage } from "@anthropic-ai/sdk/resources/beta";']) {
      expect(await restrictedImports(filePath, `${line}\nexport const x = 1;\n`)).toHaveLength(1);
    }
  });

  it("AD-32: data/platform/ai.ts may import the Anthropic SDK", async () => {
    expect(await restrictedImports("data/platform/ai.ts", 'import Anthropic from "@anthropic-ai/sdk";\nexport const x = Anthropic;\n')).toEqual([]);
  });

  it("data/hiring may import core and platform types", async () => {
    const code = 'import { person } from "@/data/core/schema";\nimport type { Tx } from "@/data/platform/db";\nexport const x: Tx | null = null;\nexport const y = person;\n';
    expect(await restrictedImports("data/hiring/lint-probe.ts", code)).toEqual([]);
  });
});
