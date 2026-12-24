/**
 * Loading skeletons (EXPERIENCE.md: State patterns). Story 19.12: a page that is normally ready in time has none, and
 * the page before stays up until it is. Plain blocks in `--surface-sunken` (DESIGN.md Part 2 "Tokens"); no other styling.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-surface-sunken ${className}`} />;
}

const panel = "rounded-(--radius-lg) border border-border bg-surface shadow-card";

/** A card of rows, as the lists on Home are drawn. */
function CardRows({ rows, title = false }: { rows: number; title?: boolean }) {
  return (
    <div className={`${panel} divide-y divide-divider`}>
      {title ? (
        <div className="flex min-h-14 items-center px-5 py-3 max-[759px]:px-4">
          <Block className="h-5 w-40" />
        </div>
      ) : null}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 px-5 py-3.5 max-[759px]:px-4">
          <Block className="h-5 w-48 max-w-full" />
          <Block className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}

/** "Needs you today" while its read is on the way. */
export function HomeListSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-busy="true" aria-label="Loading what needs you" data-testid="page-loading">
      <Block className="h-6 w-40" />
      <CardRows rows={2} />
    </div>
  );
}
