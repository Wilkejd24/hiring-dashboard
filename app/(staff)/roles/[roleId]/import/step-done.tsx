/** Step 4 of the import: what was imported, attached and skipped. */
import Link from "@/components/controls/link";
import type { ImportOutcome } from "@/data/access/import-confirm";
import { plural } from "./plural";

export function StepDone({ result }: { result: ImportOutcome }) {
  const { files } = result;
  const anyFiles = files.attached + files.skipped.length + files.leftOut > 0;
  return (
    <div
      role="status"
      className="rounded-(--radius-lg) border border-success-text/25 border-l-4 border-l-success-text bg-success-bg px-4 py-3 text-sm text-text"
      data-testid="import-done"
    >
      <p>
        <b>
          {plural(result.imported, "candidate")} imported into {result.roleTitle}
        </b>
        , marked Imported. {plural(result.skippedRows, "row")} skipped.
      </p>
      {anyFiles ? (
        <p className="mt-1" data-testid="import-done-files">
          {plural(files.attached, "file")} attached · {files.skipped.length} skipped · {files.leftOut} left out
        </p>
      ) : null}
      {files.skipped.length > 0 ? (
        <ul className="mt-1 list-disc pl-5 text-sm" data-testid="import-done-skipped">
          {files.skipped.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <b className="break-all">{f.name}</b>: {f.cause}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2">
        <Link href={`/roles/${result.roleId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4" data-testid="see-imported">
          See imported candidates
        </Link>
      </p>
    </div>
  );
}
