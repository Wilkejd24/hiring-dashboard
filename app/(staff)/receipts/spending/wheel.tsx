"use client";

import { useRouter } from "next/navigation";
import { formatCents } from "@/data/receipts/money";
import { swatch } from "./colors";
import { percent, type Slice } from "./slices";

const R = 80;
const C = 2 * Math.PI * R;

/** The old app's wheel. Tapping a slice opens or closes its line; the middle names the open one. */
export function Wheel({ slices, open, total, under, hrefs }: { slices: Slice[]; open: { key: string; label: string; cents: number } | null; total: number; under: string; hrefs: Record<string, string> }) {
  const router = useRouter();
  const faded = open !== null && slices.some((s) => s.key === open.key);
  const go = (key: string) => {
    if (hrefs[key]) router.push(hrefs[key], { scroll: false });
  };
  return (
    <div className="relative h-[220px] w-[220px]">
      <svg viewBox="0 0 200 200" className="h-full w-full" role="group" aria-label={`Spending by account line, total ${formatCents(total)}`}>
        <circle cx="100" cy="100" r={R} fill="none" className="stroke-surface-sunken" strokeWidth="28" />
        <g transform="rotate(-90 100 100)">
          {slices.map((s, i) => {
            const before = slices.slice(0, i).reduce((sum, x) => sum + x.share * C, 0);
            const length = s.share * C;
            return (
              <circle
                key={s.key}
                cx="100"
                cy="100"
                r={R}
                fill="none"
                stroke={swatch(s.color)}
                strokeWidth="28"
                strokeDasharray={`${Math.max(length - (slices.length > 1 ? 2 : 0), 0.5)} ${C}`}
                strokeDashoffset={-before}
                opacity={faded && s.key !== open.key ? 0.3 : 1}
                className="cursor-pointer outline-none transition-opacity"
                role="button"
                tabIndex={0}
                aria-label={`${s.label}: ${formatCents(s.cents)}, ${percent(s.share)}`}
                onClick={() => go(s.key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    go(s.key);
                  }
                }}
              >
                <title>{`${s.label}: ${formatCents(s.cents)} (${percent(s.share)})`}</title>
              </circle>
            );
          })}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
        <span className="line-clamp-2 text-xs text-text-muted">{open ? open.label : "Total spent"}</span>
        <span data-testid="spending-total" className="text-xl font-extrabold tabular-nums">
          {formatCents(open ? open.cents : total)}
        </span>
        {open ? null : <span className="text-xs text-text-muted">{under}</span>}
      </div>
    </div>
  );
}
