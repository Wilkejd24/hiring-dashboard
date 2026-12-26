import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import type { ScorecardAsk } from "@/data/access/scorecards";
import { formatDayTime } from "@/components/formatting/format";

/** Epic 16 story 5: the viewer's own unfilled scorecards. Server markup only. */
export function ScorecardsCard({ rows }: { rows: ScorecardAsk[] }) {
  if (rows.length === 0) return null;
  return (
    <Card title="Scorecards to fill in" count={rows.length} bodyClassName="p-0" data-testid="scorecard-asks">
      <ul className="divide-y divide-divider">
        {rows.map((s) => (
          <li key={s.interviewId} data-testid="scorecard-ask-row">
            <Link
              href={`/roles/${s.roleId}/applications/${s.applicationId}?tab=overview`}
              className="flex min-h-11 flex-col gap-0.5 px-5 py-2 no-underline hover:bg-surface-subtle max-[759px]:px-4"
            >
              <span className="break-words font-semibold text-text">{s.candidateName}</span>
              <span className="text-sm text-text-muted">
                {s.roleTitle} · Interviewed {formatDayTime(s.startsAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
