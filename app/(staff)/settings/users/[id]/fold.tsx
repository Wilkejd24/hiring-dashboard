import { ChevronRight } from "@/components/icons/icons";

/** A card that opens, its summary line readable while it is closed. */
export function Fold({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-(--radius-lg) border border-border bg-surface shadow-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-(--radius-lg) px-5 py-4 hover:bg-surface-subtle max-[759px]:px-4 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col">
          <span className="font-semibold">{title}</span>
          <span className="text-[13px] font-medium text-text-muted">{line}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-divider px-5 py-4 max-[759px]:px-4">{children}</div>
    </details>
  );
}
