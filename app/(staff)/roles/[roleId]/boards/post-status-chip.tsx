/** The chip that says in words where a board post stands: not posted, posted, ended or taken down. */
import { Chip } from "@/components/display/chip";
import { postStatus } from "@/data/hiring/board-post-status";
import type { BoardPostRow } from "@/data/hiring/board-posts";
import { formatChurchDate } from "@/components/formatting/format";

function statusText(post: BoardPostRow | undefined, today: string): string {
  const s = postStatus(post, today);
  switch (s.kind) {
    case "not_posted":
      return "Not posted";
    case "taken_down":
      return `Taken down ${formatChurchDate(s.takenDownOn)}`;
    case "ended":
      return "Ended";
    default:
      return s.endsOn ? `Posted, ends ${formatChurchDate(s.endsOn)}` : `Posted ${formatChurchDate(s.postedOn)}`;
  }
}

export function StatusChip({ post, today }: { post: BoardPostRow | undefined; today: string }) {
  const kind = postStatus(post, today).kind;
  return (
    <Chip variant={kind === "posted" ? "success" : kind === "ended" ? "warning" : "neutral"} data-testid="board-status">
      {statusText(post, today)}
    </Chip>
  );
}
