/** Step 3 of the import: the rows that will be created, linked or skipped, and the ZIP's files, before anything is saved. */
import type { ImportPreview } from "@/data/access/import";
import type { Chip } from "./import-types";
import { ReviewFiles } from "./review-files";
import { ReviewRow } from "./review-row";
import { th } from "./table-cells";

const CHIPS: { key: Chip; label: string }[] = [
  { key: "create", label: "Will create" },
  { key: "linked", label: "Linked to an existing person" },
  { key: "skipped", label: "Skipped" },
];

export function StepReview({
  preview,
  chip,
  onChip,
  assignments,
  onAssign,
}: {
  preview: ImportPreview;
  chip: Chip;
  onChip: (chip: Chip) => void;
  assignments: Record<string, number>;
  onAssign: (fileName: string, rowIndex: number | null) => void;
}) {
  const rows = preview.rows.filter((r) => (chip === "create" ? r.status === "create" : chip === "linked" ? r.status === "linked" : r.status === "skipped"));
  const { files } = preview;
  const hasFiles = files.matched.length + files.unmatched.length + files.skipped.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="review-rows">
        <h4 className="mb-1">Review · nothing saved yet</h4>
        <div className="my-3 flex flex-wrap gap-1.5" role="group" aria-label="Rows">
          {CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={c.key === chip}
              onClick={() => onChip(c.key)}
              className={`min-h-[30px] rounded-full border px-3 py-1 text-[13px] font-semibold max-[759px]:min-h-11 ${
                c.key === chip ? "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"
              }`}
              data-testid={`chip-${c.key}`}
            >
              {c.label}
              <b className="ml-1 font-bold tabular-nums">{preview.counts[c.key]}</b>
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>Row</th>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Email address</th>
                <th scope="col" className={th}>Stage</th>
                <th scope="col" className={th}>Outcome</th>
                <th scope="col" className={th}>Rating</th>
                <th scope="col" className={th}>Decision date</th>
                <th scope="col" className={th}>Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <ReviewRow key={r.index} row={r} />
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="px-3 py-4 text-sm text-text-muted">No rows here.</p> : null}
        </div>
      </div>

      {hasFiles ? <ReviewFiles preview={preview} assignments={assignments} onAssign={onAssign} /> : null}
    </div>
  );
}
