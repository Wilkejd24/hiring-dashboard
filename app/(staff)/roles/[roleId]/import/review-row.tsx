/** One row of the CSV file as the review step lists it. */
import type { PreviewRow } from "@/data/access/import";
import { chipClass } from "@/components/display/chip";
import { formatDay } from "@/components/formatting/format";
import { OutcomeBadge, RatingBadge } from "@/components/candidate/badges";
import { td } from "./table-cells";

/** "May 1, 2025" from "2025-05-01" (stored at 12:00 UTC, so the day never shifts). */
const showDay = (iso: string) => formatDay(new Date(`${iso}T12:00:00Z`));

export function ReviewRow({ row }: { row: PreviewRow }) {
  return (
    <tr className="border-b border-border last:border-b-0" data-testid="review-row">
      <td className={`${td} tabular-nums`}>{row.line}</td>
      <td className={td}>{row.name || <span className="text-text-muted">(no name)</span>}</td>
      <td className={`${td} break-all`}>{row.email ?? "—"}</td>
      <td className={td}>{row.stage?.name ?? "—"}</td>
      <td className={td}>{row.outcome ? <OutcomeBadge outcome={row.outcome} /> : "—"}</td>
      <td className={td} data-testid="review-rating">
        <RatingBadge rating={row.rating} />
      </td>
      <td className={`${td} tabular-nums`} data-testid="review-date">
        {row.outcome ? (row.decisionDate ? showDay(row.decisionDate) : "Import day") : "—"}
      </td>
      <td className={td} data-testid="review-note">
        {row.status === "skipped" ? (
          <span className={chipClass("danger")}>Skipped: {row.cause}</span>
        ) : row.linkedPerson ? (
          <>
            <span className={chipClass("info")}>
              Same person
            </span>{" "}
            {row.linkedPerson.otherRoles.length > 0 ? (
              <span className="text-text-muted">also in {row.linkedPerson.otherRoles.join(", ")}</span>
            ) : null}
          </>
        ) : null}
      </td>
    </tr>
  );
}
