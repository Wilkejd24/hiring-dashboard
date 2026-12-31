import { button } from "@/components/controls/styles";
import { kindOf, type Need } from "@/data/communications/kinds";
import { KIND_ICON } from "./kind-icons";

/** Story 22.16: the table, folded to the kind that was picked. */
export function KindBar({ need, change }: { need: Need; change: () => void }) {
  const { name, line, icon } = kindOf(need);
  const Icon = KIND_ICON[icon];
  return (
    <div className="flex items-center gap-3 rounded-(--radius-lg) bg-accent-soft px-4 py-3" data-testid="kind-bar">
      <Icon size={20} className="shrink-0 text-accent" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-semibold">{name}</span>
        <span className="text-[13px] text-accent-soft-text">{line}</span>
      </div>
      <button type="button" className={`${button({ variant: "secondary" })} min-h-11 shrink-0`} onClick={change}>
        Change
      </button>
    </div>
  );
}
