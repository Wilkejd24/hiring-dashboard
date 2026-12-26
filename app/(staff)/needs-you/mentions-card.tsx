import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import type { MentionItem } from "@/data/access/mentions";
import { formatDayTime } from "@/components/formatting/format";

/** Epic 16 story 7: unopened mentions. One row each; opening the candidate clears theirs. Server markup only. */
export function MentionsCard({ rows }: { rows: MentionItem[] }) {
  if (rows.length === 0) return null;
  return (
    <Card title="Mentions" count={rows.length} bodyClassName="p-0" data-testid="mentions">
      <ul className="divide-y divide-divider">
        {rows.map((m) => (
          <li key={m.noteId} data-testid="mention-row">
            <Link
              href={`/roles/${m.roleId}/applications/${m.applicationId}?tab=activity&note=${m.noteId}`}
              // A prefetch must not count as opening.
              prefetch={false}
              className="flex min-h-11 flex-col gap-0.5 px-5 py-2 no-underline hover:bg-surface-subtle max-[759px]:px-4"
            >
              <span className="break-words font-semibold text-text">
                {m.authorName} mentioned you about {m.candidateName}
              </span>
              <span className="text-sm text-text-muted">
                {m.roleTitle} · {formatDayTime(m.createdAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
