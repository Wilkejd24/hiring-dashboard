/**
 * Loading skeletons (EXPERIENCE.md: State patterns), shown by the staff `loading.tsx` files while a page reads its
 * data. The header and navigation stay put, so a click answers at once. Same tokens as the search skeleton.
 */

function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-alabaster ${className}`} />;
}

function Line({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-porcelain ${className}`} />;
}

/** A page title over a card of rows: Needs you, Roles, a role, Settings and the other list pages. */
export function ListPageSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label={label} data-testid="page-loading">
      <Bar className="h-9 w-64 rounded-md" />
      <div className="flex flex-col gap-4 rounded-lg border border-alabaster bg-white p-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Bar className="h-5 w-48" />
            <Line className="h-4 w-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

/** The candidate profile: name and stage, the tab bar, then two columns of cards. */
export function ProfileSkeleton() {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label="Loading candidate" data-testid="page-loading">
      <Line className="h-4 w-40" />
      <Bar className="h-9 w-72 rounded-md" />
      <Line className="h-4 w-56" />
      <div className="flex gap-2 border-b border-alabaster pb-2">
        {[0, 1, 2].map((i) => (
          <Bar key={i} className="h-7 w-24 rounded-md" />
        ))}
      </div>
      <div className="grid gap-4 min-[760px]:grid-cols-2">
        {[0, 1].map((col) => (
          <div key={col} className="flex flex-col gap-4">
            {[0, 1].map((card) => (
              <div key={card} className="flex flex-col gap-2 rounded-lg border border-alabaster bg-white p-5">
                <Bar className="h-5 w-32" />
                <Line className="h-4 w-full" />
                <Line className="h-4 w-5/6" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
