"use client";

import { useRef, useState, type ReactNode } from "react";

const TABS = [
  { id: "resume", label: "Resume" },
  { id: "answers", label: "Answers" },
] as const;

/** Story 18.2: resume and answers side by side; below 760px, two tabs (arrow keys move between them). */
export function ReviewPanels({ resume, answers }: { resume: ReactNode; answers: ReactNode }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("resume");
  const bar = useRef<HTMLDivElement>(null);
  const card = (id: (typeof TABS)[number]["id"]) =>
    `min-w-0 rounded-(--radius-lg) border border-border bg-surface shadow-card ${tab === id ? "" : "max-[759px]:hidden"}`;
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={bar}
        role="tablist"
        aria-label="Applicant"
        className="flex gap-1 border-b border-border min-[760px]:hidden"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          const next = tab === "resume" ? "answers" : "resume";
          setTab(next);
          bar.current?.querySelector<HTMLElement>(`#review-tab-${next}`)?.focus();
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`review-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`review-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`-mb-px min-h-11 cursor-pointer border-0 border-b-2 bg-transparent px-4 text-sm font-semibold ${tab === t.id ? "border-brand text-text" : "border-transparent text-text-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 min-[760px]:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <div id="review-resume" className={card("resume")}>
          {resume}
        </div>
        <div id="review-answers" className={card("answers")}>
          {answers}
        </div>
      </div>
    </div>
  );
}
