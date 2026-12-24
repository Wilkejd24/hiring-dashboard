/**
 * Loading skeletons (EXPERIENCE.md: State patterns). Story 19.12: a page that is normally ready in time has none, and
 * the page before stays up until it is. Plain blocks in `--surface-sunken` (DESIGN.md Part 2 "Tokens"); no other styling.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-surface-sunken ${className}`} />;
}

/** As wide as the page that is coming, so nothing moves sideways. */
type PageWidth = "" | "max-w-[680px]" | "max-w-[900px]";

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

const panel = "rounded-(--radius-lg) border border-border bg-surface shadow-card";

/** A card of rows, as the lists on Today, Reports, Keep in mind and Settings are drawn. */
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

function GreetingBlocks() {
  return (
    <div className="flex flex-col gap-1">
      <Block className="h-7 w-72 max-w-full" />
      <Block className="h-5 w-56" />
    </div>
  );
}

/** Home while it is on its way: the greeting and date. */
export function HomeSkeleton() {
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" aria-busy="true" aria-label="Loading Home" data-testid="page-loading">
      <GreetingBlocks />
    </section>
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

/** The "Roles" link and title that open Reports and Keep in mind. */
function BackAndTitle() {
  return (
    <>
      <Block className="my-0.5 h-4 w-10" />
      <Block className="h-7 w-56" />
    </>
  );
}

/** A Settings tab, under the tabs: title and description (with its button), then a card. */
export function SettingsSkeleton({ gap = "gap-8", button = false, panel: filter = false, width = "" }: { gap?: "gap-4" | "gap-6" | "gap-8"; button?: boolean; panel?: boolean; width?: PageWidth }) {
  return (
    <section className={`mx-auto flex w-full flex-col ${width} ${gap}`} aria-busy="true" aria-label="Loading settings" data-testid="page-loading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex w-full max-w-[60ch] flex-col gap-2">
          <Block className="h-7 w-56" />
          <Block className="h-5 w-full" />
        </div>
        {button ? <Block className="h-11 w-36" /> : null}
      </div>
      {filter ? <Block className="h-28 w-full" /> : null}
      <CardRows rows={4} />
    </section>
  );
}
