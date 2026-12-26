/** What is missing, what to do, at most one secondary action (DESIGN.md "Empty state"). Put it inside its card. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
  ...rest
}: {
  /** A 20px icon from `components/icons/icons.tsx`. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title" | "children">) {
  return (
    <div className="flex flex-col items-center gap-1 px-5 py-8 text-center" {...rest}>
      {icon ? <span className="mb-1 text-text-muted">{icon}</span> : null}
      <p className="text-sm font-semibold text-text">{title}</p>
      {hint ? <p className="text-[13px] font-semibold text-text-muted">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
