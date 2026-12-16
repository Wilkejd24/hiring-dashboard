/** Search cold load (EXPERIENCE.md: State patterns): skeleton results. */
export default function SearchLoading() {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label="Searching">
      <div className="h-9 w-64 animate-pulse rounded-md bg-alabaster" />
      <div className="flex flex-col gap-4 rounded-(--radius-lg) border border-alabaster bg-white p-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="h-5 w-48 animate-pulse rounded bg-alabaster" />
            <div className="h-4 w-full animate-pulse rounded bg-porcelain" />
          </div>
        ))}
      </div>
    </section>
  );
}
