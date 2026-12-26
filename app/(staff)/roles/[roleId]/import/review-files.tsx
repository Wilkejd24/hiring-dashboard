/** The files from the ZIP on the review step: not matched (assign or leave out), matched and skipped. */
import type { ImportPreview } from "@/data/access/import";
import { formatFileSize } from "@/data/core/document-types";
import { inputClass } from "@/components/controls/styles";
import { plural } from "./plural";
import { td, th } from "./table-cells";

export function ReviewFiles({
  preview,
  assignments,
  onAssign,
}: {
  preview: ImportPreview;
  assignments: Record<string, number>;
  onAssign: (fileName: string, rowIndex: number | null) => void;
}) {
  const creating = preview.rows.filter((r) => r.status !== "skipped");
  const byIndex = new Map(preview.rows.map((r) => [r.index, r]));
  const { files } = preview;

  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="review-files">
      <h4 className="mb-1">Files from the ZIP</h4>
      <p className="mb-3 text-sm">
        {plural(files.matched.length, "file")} matched · {files.unmatched.length} to assign or leave out · {files.skipped.length} skipped
      </p>
      {files.unmatched.length > 0 ? (
        <>
          <h3 className="mt-2 mb-1 text-base">Not matched</h3>
          <p className="mb-2 text-sm text-text-muted">
            These names match no candidate, or more than one. Choose who each belongs to, or leave it out.
          </p>
          <table className="w-full text-left text-sm" data-testid="unmatched-files">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>File</th>
                <th scope="col" className={th}>Size</th>
                <th scope="col" className={th}>Attach to</th>
              </tr>
            </thead>
            <tbody>
              {files.unmatched.map((f) => {
                const first = f.rowIndexes.map((i) => byIndex.get(i)!).filter(Boolean);
                const rest = creating.filter((r) => !f.rowIndexes.includes(r.index));
                const value = assignments[f.name];
                return (
                  <tr key={f.name} className="border-b border-border last:border-b-0" data-testid="unmatched-file">
                    <td className={`${td} break-all`}>{f.name}</td>
                    <td className={`${td} tabular-nums`}>{formatFileSize(f.size)}</td>
                    <td className={td}>
                      <select
                        className={inputClass}
                        value={value === undefined ? "" : String(value)}
                        aria-label={`Attach ${f.name} to`}
                        onChange={(e) => onAssign(f.name, e.target.value === "" ? null : Number(e.target.value))}
                      >
                        <option value="">Leave out</option>
                        {first.length > 0 ? (
                          <optgroup label="Names that match">
                            {first.map((r) => (
                              <option key={r.index} value={r.index}>
                                {r.name} (row {r.line})
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                        <optgroup label={first.length > 0 ? "Other candidates" : "Candidates in this import"}>
                          {rest.map((r) => (
                            <option key={r.index} value={r.index}>
                              {r.name} (row {r.line})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      ) : null}
      {files.matched.length > 0 ? (
        <>
          <h3 className="mt-4 mb-1 text-base">Matched</h3>
          <table className="w-full text-left text-sm" data-testid="matched-files">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>File</th>
                <th scope="col" className={th}>Size</th>
                <th scope="col" className={th}>Candidate</th>
              </tr>
            </thead>
            <tbody>
              {files.matched.map((f) => (
                <tr key={f.name} className="border-b border-border last:border-b-0" data-testid="matched-file">
                  <td className={`${td} break-all`}>{f.name}</td>
                  <td className={`${td} tabular-nums`}>{formatFileSize(f.size)}</td>
                  <td className={td}>{byIndex.get(f.rowIndex)?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {files.skipped.length > 0 ? (
        <>
          <h3 className="mt-4 mb-1 text-base">Skipped</h3>
          <table className="w-full text-left text-sm" data-testid="skipped-files">
            <tbody>
              {files.skipped.map((f, i) => (
                <tr key={`${f.name}-${i}`} className="border-b border-border last:border-b-0" data-testid="skipped-file">
                  <td className={`${td} break-all`}>{f.name}</td>
                  <td className={td}>Skipped: {f.cause}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}
