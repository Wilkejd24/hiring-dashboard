/** Shown instead of a page the signed-in user has no permission for (E01-REQ-11/12). */
export function Refused() {
  return (
    <section className="flex flex-col gap-4" data-testid="refused">
      <p className="eyebrow">No access</p>
      <h1>Not allowed</h1>
      <p role="alert" className="rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-base shadow-card">
        You do not have permission to see this page. Ask an admin if you need access.
      </p>
    </section>
  );
}
