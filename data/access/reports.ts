import { reportFilterSchema, reportTx, type Report, type ReportFilter } from "@/data/hiring/reports";
import { withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";

/**
 * Story 16.10: reports through the data access layer. Needs
 * `candidate.manage`. A limited role is counted only for its team and admins.
 */

export type { Report, ReportFilter };

export async function getReport(actor: Actor | null, input: unknown): Promise<{ filter: ReportFilter; report: Report }> {
  const filter = reportFilterSchema.parse(input);
  const report = await withAccess<Report>(
    actor,
    {
      permission: "candidate.manage",
      action: "report.viewed",
      record: { type: "report" },
      details: (r) => ({ candidateCount: r.candidates, filledRoleCount: r.filled.length }),
    },
    async (tx, viewer) => {
      const scope = await roleScopeTx(tx, viewer);
      return reportTx(tx, filter, (roleId) => canSee(scope, roleId));
    },
  );
  return { filter, report };
}
