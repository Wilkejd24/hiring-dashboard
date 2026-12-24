/**
 * The old app's dark bar (story 21.4). On a phone it sits above the tab bar, clear of the + in its middle; on a wide
 * screen at the bottom of the column.
 */
export function Bar({ words, needs, children }: { words: string; needs: string; children: React.ReactNode }) {
  return (
    <>
      {/* Room for the list to scroll clear of the bar. */}
      <div aria-hidden="true" className="h-28 min-[760px]:hidden" />
      <div data-hand-in-bar className="z-10 max-[759px]:fixed max-[759px]:inset-x-3 max-[759px]:bottom-[calc(var(--tabbar-h)+1.25rem)] min-[760px]:sticky min-[760px]:bottom-4">
        <section aria-label="To hand in" className="flex items-center gap-3 rounded-(--radius-lg) bg-inverse py-3 pl-4 pr-3 text-(--inverse-surface) shadow-pop">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold tabular-nums">{words}</p>
            {needs ? <p className="text-[13px] text-inverse-muted">{needs}</p> : null}
          </div>
          {children}
        </section>
      </div>
    </>
  );
}
