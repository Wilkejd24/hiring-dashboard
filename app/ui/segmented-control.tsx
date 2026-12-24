import Link from "@/app/ui/link";

export type Segment = { key: string; label: React.ReactNode; href?: string; testId?: string };

const TRACK = "inline-flex gap-0.5 rounded-(--radius) bg-surface-sunken p-0.5";
const SEG = "inline-flex min-h-8 items-center justify-center rounded-md px-3 text-[13px] font-semibold no-underline hover:no-underline max-[759px]:min-h-10";
const ON = "bg-surface text-accent-soft-text shadow-card";
const OFF = "text-text-muted hover:text-text";

/**
 * A filter as a segmented control (DESIGN.md "Tabs"). Segments with an `href` render
 * links (`aria-current="page"` on the selected one); the rest render buttons
 * (`aria-pressed`) and call `onSelect`.
 */
export function SegmentedControl({
  segments,
  selected,
  onSelect,
  label,
}: {
  segments: Segment[];
  selected: string;
  onSelect?: (key: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className={TRACK}>
      {segments.map((s) => {
        const on = s.key === selected;
        const cls = `${SEG} ${on ? ON : OFF}`;
        return s.href ? (
          <Link key={s.key} href={s.href} aria-current={on ? "page" : undefined} data-testid={s.testId} className={cls}>
            {s.label}
          </Link>
        ) : (
          <button key={s.key} type="button" aria-pressed={on} data-testid={s.testId} onClick={() => onSelect?.(s.key)} className={cls}>
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
