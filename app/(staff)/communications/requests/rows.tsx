import Link from "@/app/ui/link";

/** A titled card of rows: every part of the Requests list looks the same. */
export function List({ title, testId, empty, note, children }: { title: string; testId: string; empty?: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2" data-testid={testId}>
      <h2 className="m-0 text-base">{title}</h2>
      {note}
      {empty ? <p className="m-0 text-sm text-text-muted">{empty}</p> : <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">{children}</ul>}
    </section>
  );
}

/** One line: what it is, a few words under it, who has it, and its chip and button at the end. */
export function Row({ testId, href, title, line, owner, children }: { testId: string; href: string; title: string; line: string; owner?: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-testid={testId}>
      <div className="min-w-0 flex-1 basis-52">
        <Link href={href} className="block break-words font-semibold text-text no-underline hover:underline">
          {title}
        </Link>
        <span className="block break-words text-sm text-text-muted">{line}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {owner ? <span className="text-sm">{owner}</span> : null}
        {children}
      </div>
    </li>
  );
}
