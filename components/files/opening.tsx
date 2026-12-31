/** What shows while a document opens. */
export function Opening({ fileName }: { fileName: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2 p-8 text-sm text-text-muted">
      <span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-2 border-alabaster border-t-accent" />
      Opening {fileName}…
    </div>
  );
}
