/**
 * Loading skeletons (EXPERIENCE.md: State patterns), shown while a staff page reads its data. The header stays put,
 * so a click answers at once. Plain blocks in `--surface-sunken` (DESIGN.md Part 2 "Tokens"); no other styling.
 */

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-surface-sunken ${className}`} />;
}

/** As wide as the page that is coming, so nothing moves sideways. */
type PageWidth = "" | "max-w-[680px]" | "max-w-[860px]" | "max-w-[900px]";

/** A page title over a card of rows, where the page will have them: Roles, a role and its sub-pages, search. */
export function ListPageSkeleton({ label = "Loading", width = "" }: { label?: string; width?: PageWidth }) {
  return (
    <section className={`mx-auto flex w-full flex-col gap-6 ${width}`} aria-busy="true" aria-label={label} data-testid="page-loading">
      <Block className="h-9 w-64 max-w-full max-[759px]:h-11" />
      <CardRows rows={5} title />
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

/** Today: the greeting and date, then two headed cards. */
export function TodaySkeleton() {
  return (
    <section className="flex flex-col gap-7" aria-busy="true" aria-label="Loading Today" data-testid="page-loading">
      <GreetingBlocks />
      {[2, 3].map((rows) => (
        <div key={rows} className="flex flex-col gap-2.5">
          <Block className="h-6 w-40" />
          <CardRows rows={rows} />
        </div>
      ))}
    </section>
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

/** Reports: the title, the filter row, the note, then the three tables. */
export function ReportsSkeleton() {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label="Loading reports" data-testid="page-loading">
      <div>
        <BackAndTitle />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {["w-48 max-[759px]:w-full", "w-40", "w-40", "w-20"].map((width, i) => (
          <div key={i} className={`flex flex-col gap-1 ${width}`}>
            {i < 3 ? <Block className="h-5 w-12" /> : null}
            <Block className="h-11 w-full" />
          </div>
        ))}
      </div>
      <Block className="h-10 w-full max-w-prose" />
      {[0, 1, 2].map((i) => (
        <CardRows key={i} rows={2} title />
      ))}
    </section>
  );
}

/** Keep in mind: the title and its line, the search box, the list. */
export function KeptSkeleton() {
  return (
    <section className="flex flex-col gap-4" aria-busy="true" aria-label="Loading Keep in mind" data-testid="page-loading">
      <div>
        <BackAndTitle />
        <Block className="my-0.5 h-4 w-full max-w-md" />
      </div>
      <Block className="h-11 w-full max-w-md" />
      <CardRows rows={4} />
    </section>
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
