/** A white surface with a hairline and faint shadow; optional header (DESIGN.md "Card"). */
export function Card({
  title,
  count,
  actions,
  children,
  className = "",
  bodyClassName = "",
  headerClassName = "",
  as: Tag = "section",
  ...rest
}: {
  title?: React.ReactNode;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  /** Pass `p-0` to let a table or list run edge to edge. */
  bodyClassName?: string;
  /** Extra classes on the header row (phone layouts). */
  headerClassName?: string;
  as?: "section" | "div" | "article";
} & Omit<React.HTMLAttributes<HTMLElement>, "title" | "className" | "children">) {
  const hasHeader = title !== undefined || actions !== undefined;
  return (
    <Tag className={`rounded-(--radius-lg) border border-border bg-surface shadow-card ${className}`.trim()} {...rest}>
      {hasHeader ? (
        <div className={`flex min-h-14 items-center justify-between gap-3 border-b border-divider px-5 py-3 max-[759px]:px-4 ${headerClassName}`}>
          <div className="flex min-w-0 items-center gap-2">
            {title !== undefined ? <h3 className="min-w-0">{title}</h3> : null}
            {count !== undefined ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-neutral-bg px-1.5 text-xs font-semibold tabular-nums text-neutral-text">
                {count}
              </span>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={bodyClassName || "px-5 py-4 max-[759px]:px-4 max-[759px]:py-3.5"}>{children}</div>
    </Tag>
  );
}
