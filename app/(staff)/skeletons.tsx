/**
 * Loading skeletons (EXPERIENCE.md: State patterns), shown while a staff page reads its data. The header stays put,
 * so a click answers at once. Plain blocks in `--surface-sunken` (DESIGN.md Part 2 "Tokens"); no other styling.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-surface-sunken ${className}`} />;
}

/** A page title over a few rows: Needs you, Roles, a role and its sub-pages. */
export function ListPageSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label={label} data-testid="page-loading">
      <Block className="h-9 w-64" />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Block className="h-5 w-48" />
          <Block className="h-4 w-full" />
        </div>
      ))}
    </section>
  );
}

/** The candidate profile: name, stage, the tab bar, then a few blocks. */
export function ProfileSkeleton() {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label="Loading candidate" data-testid="page-loading">
      <Block className="h-4 w-40" />
      <Block className="h-9 w-72" />
      <Block className="h-4 w-56" />
      <Block className="h-8 w-80" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Block className="h-5 w-32" />
          <Block className="h-4 w-full" />
          <Block className="h-4 w-5/6" />
        </div>
      ))}
    </section>
  );
}
