/** The up, down and remove buttons of a row on the Setup tab, and their shared look. */
import { ArrowDown, ArrowUp, X } from "./row-icons";

export const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-(--radius) border border-border-strong bg-surface text-text enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40 max-[759px]:size-11";

/** Up/down/remove buttons for one row. */
export function RowButtons({ name, index, count, disabled, onMove, onRemove }: {
  name: string;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <span className="flex gap-1">
      <button type="button" className={iconButton} aria-label={`Move ${name} up`} disabled={disabled || index === 0} onClick={() => onMove(-1)}>
        <ArrowUp />
      </button>
      <button type="button" className={iconButton} aria-label={`Move ${name} down`} disabled={disabled || index === count - 1} onClick={() => onMove(1)}>
        <ArrowDown />
      </button>
      <button type="button" className={iconButton} aria-label={`Remove ${name}`} disabled={disabled} onClick={onRemove}>
        <X />
      </button>
    </span>
  );
}
