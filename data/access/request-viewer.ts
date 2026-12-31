import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { listJobsOf, type JobRow, type RequestRow } from "@/data/communications/request-queries";
import { handles } from "./communications";
import type { UserActor } from "./index";

/**
 * Who may see one request: the asker, whoever handles requests and whoever has a job on it, with the module or without
 * (story 19.22). To anyone else it isn't there. Its page and its files (story 22.13) ask here.
 */

export type RequestViewer = {
  /** The module is open to them. */
  open: boolean;
  mine: boolean;
  canManage: boolean;
  /** The jobs on it they may see: all of them with the module, else their own. */
  jobs: JobRow[];
  /** Story 22.16: the file to print is for the asker, whoever handles requests and whoever has the printing. */
  printFile: boolean;
};

export async function viewerOfTx(tx: Tx, a: UserActor, row: Pick<RequestRow, "id" | "requestedBy">) {
  const open = can(a, "communications.view");
  const jobs = (await listJobsOf(tx, row.id)).filter((j) => open || j.ownerId === a.userId);
  const canManage = handles(a);
  const mine = open && row.requestedBy === a.userId;
  if (!mine && !canManage && !jobs.some((j) => j.ownerId === a.userId)) return null;
  return { open, mine, canManage, jobs, printFile: mine || canManage || jobs.some((j) => j.kind === "print" && j.ownerId === a.userId) };
}
