/** One thing to do: what it is, what it does, and its button. */
export function ActionRow({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-[759px]:px-4">
      <p className="flex min-w-0 flex-1 basis-60 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-[13px] font-medium text-text-muted">{line}</span>
      </p>
      {children}
    </div>
  );
}
