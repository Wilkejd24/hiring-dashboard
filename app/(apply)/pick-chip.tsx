"use client";

// A radio button or checkbox drawn as a tap-to-pick chip.

/** A pick chip: a visually hidden radio or checkbox (the `peer`) with a styled face. */
const chipFace =
  "flex min-h-11 w-full cursor-pointer select-none items-center justify-center gap-1.5 rounded-(--radius) border border-border-strong bg-surface px-3 py-1.5 text-center text-base font-semibold text-text transition-colors duration-[120ms] hover:bg-surface-subtle peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent-soft-text peer-checked:shadow-[inset_0_0_0_1px_var(--accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:cursor-not-allowed peer-disabled:opacity-40 peer-disabled:hover:bg-surface";

/** One chip of a radio group or a checkbox set. */
export function Chip({
  type,
  id,
  name,
  value,
  checked,
  disabled,
  onChange,
  children,
  label,
  invalid,
}: {
  type: "radio" | "checkbox";
  id: string;
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  /** The accessible name, when the face shows something shorter. */
  label?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <label htmlFor={id} className={chipFace}>
        {children}
      </label>
    </div>
  );
}
