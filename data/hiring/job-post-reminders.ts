// The posted jobs that need a person to act on a job board.

import { inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { addDays } from "./start-date";
import { isListed, type RoleStatus } from "./model";
import { boardByKey } from "./job-boards";

/** Story 13.4 (E13-REQ-35): a posted job that needs a person to act on a board. */
export type JobPostReminder = {
  postId: string;
  roleId: string;
  roleTitle: string;
  boardName: string;
  kind: "take_down" | "ending_soon";
  /** The post's end date, when it has one (shown as "Ends <Mon D>"). */
  endsOn: string | null;
};
export type JobPostFacts = { id: string; roleId: string; boardKey: string; boardName: string | null; endsOn: string | null; takenDownOn: string | null };
export type JobPostRoleFacts = { id: string; title: string; status: string; takesApplications: boolean; applyBy?: string | null };

/**
 * E13-REQ-35: Take down: a post not taken down, whose end date is empty or today
 * or later, while its role is not listed (Filled, Closed, On hold, past its
 * apply-by date, or online applications off). Ending soon: not taken down, end
 * date from today to today + 3 days, role listed. Take down rows come first.
 */
export function jobPostReminders(posts: readonly JobPostFacts[], roles: readonly JobPostRoleFacts[], today: string, boardNameOf: (p: JobPostFacts) => string = (p) => p.boardName ?? boardByKey(p.boardKey)?.name ?? p.boardKey): JobPostReminder[] {
  const byId = new Map(roles.map((r) => [r.id, r]));
  const soon = addDays(today, 3);
  const out: JobPostReminder[] = [];
  for (const p of posts) {
    const r = byId.get(p.roleId);
    if (!r || p.takenDownOn) continue;
    const listed = isListed({ ...r, status: r.status as RoleStatus }, today);
    const base = { postId: p.id, roleId: r.id, roleTitle: r.title, boardName: boardNameOf(p), endsOn: p.endsOn };
    if (!listed && (p.endsOn === null || p.endsOn >= today)) out.push({ ...base, kind: "take_down" });
    else if (listed && p.endsOn !== null && p.endsOn >= today && p.endsOn <= soon) out.push({ ...base, kind: "ending_soon" });
  }
  return out.sort((a, b) => (a.kind === b.kind ? (a.endsOn ?? "9999").localeCompare(b.endsOn ?? "9999") : a.kind === "take_down" ? -1 : 1));
}

/** E13-REQ-35: the reminders from the database. Role data only; no applicant data. */
export async function jobPostsNeedsYouTx(tx: Tx, today: string): Promise<JobPostReminder[]> {
  const posts = await tx
    .select({
      id: schema.jobBoardPost.id,
      roleId: schema.jobBoardPost.roleId,
      boardKey: schema.jobBoardPost.boardKey,
      boardName: schema.jobBoardPost.boardName,
      endsOn: schema.jobBoardPost.endsOn,
      takenDownOn: schema.jobBoardPost.takenDownOn,
    })
    .from(schema.jobBoardPost)
    .where(isNull(schema.jobBoardPost.takenDownOn));
  if (posts.length === 0) return [];
  const roles = await tx
    .select({ id: schema.role.id, title: schema.role.title, status: schema.role.status, takesApplications: schema.role.takesApplications, applyBy: schema.role.applyBy })
    .from(schema.role)
    .where(inArray(schema.role.id, [...new Set(posts.map((p) => p.roleId))]));
  return jobPostReminders(posts, roles, today, (p) => p.boardName ?? boardByKey(p.boardKey)?.name ?? p.boardKey);
}
