"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "@/components/controls/link";

/**
 * Story 19.10: what is around every practice screen: the dark bar with the one thing to do now, and a ring around the
 * control to use. The ring follows `data-guide` on the real controls. When the instruction changes, focus goes to it,
 * so it is read out; `reveal` also brings the control into view, where what is above it needs no look.
 */
export function PracticeFrame({ at, of, stop, ring, reveal = false, instruction, children }: { at: number; of: number; stop: string; ring: string[]; reveal?: boolean; instruction: ReactNode; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);

  // The trip form fills the phone's screen below the bar, so it has to know how tall the bar is.
  useEffect(() => {
    const measure = () => frame.current?.style.setProperty("--practice-h", `${Math.round(bar.current?.getBoundingClientRect().bottom ?? 0)}px`);
    const watch = new ResizeObserver(measure);
    watch.observe(bar.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    words.current?.focus({ preventScroll: true });
    if (!reveal) return;
    let gone = false;
    // A picture that is still loading would push the control away again.
    void Promise.all([...(frame.current?.querySelectorAll("img") ?? [])].map((img) => img.decode().catch(() => null))).then(() => {
      if (gone) return;
      const control = [...(frame.current?.querySelectorAll<HTMLElement>("[data-guide]") ?? [])].find((el) => el.offsetParent !== null && ring.some((r) => el.matches(r)));
      const box = control?.getBoundingClientRect();
      if (box && box.bottom > window.innerHeight - 90) control!.scrollIntoView({ block: "center" });
    });
    return () => {
      gone = true;
    };
    // Only when the instruction changes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  return (
    <div ref={frame} data-practice className="flex flex-col gap-6">
      <style>{`${ring.map((r) => `[data-practice] ${r}`).join(",")}{box-shadow:0 0 0 3px var(--bg),0 0 0 6px var(--charcoal-ink)}`}</style>
      <div
        ref={bar}
        role="region"
        aria-label="Practice"
        data-testid="practice-bar"
        className="sticky top-0 z-20 -mx-4 -mt-6 grid grid-cols-[1fr_auto] items-center gap-x-4 bg-inverse px-4 pb-3 pt-[max(0.25rem,env(safe-area-inset-top))] text-on-inverse min-[760px]:-mx-8 min-[760px]:-mt-8 min-[760px]:min-h-14 min-[760px]:grid-cols-[auto_1fr_auto_auto] min-[760px]:px-8 min-[760px]:py-1"
      >
        <p className="flex items-center gap-2.5 text-[13px]">
          <span className="rounded-full bg-on-inverse px-2.5 py-0.5 font-semibold text-inverse">Practice</span>
          Nothing here is saved
        </p>
        <Link href={stop} className="-mr-2 inline-flex min-h-11 items-center rounded-(--radius) px-2 text-base font-semibold text-on-inverse hover:text-on-inverse focus-visible:outline-on-inverse min-[760px]:order-last">
          Stop<span className="sr-only"> practice</span>
        </Link>
        <p ref={words} tabIndex={-1} data-testid="practice-instruction" className="text-base font-semibold outline-none max-[759px]:col-span-2 min-[760px]:border-l min-[760px]:border-on-inverse/30 min-[760px]:pl-4">
          {instruction}
        </p>
        <p className="text-[13px] max-[759px]:col-span-2 max-[759px]:mt-0.5">
          {at} of {of}
        </p>
      </div>
      <div className="mx-auto w-full max-w-[1096px]">{children}</div>
    </div>
  );
}

/** "Tap" where there is a finger, "Press" where there is a mouse, as the two layouts are told apart everywhere else. */
export function ByScreen({ phone, laptop }: { phone: string; laptop: string }) {
  return (
    <>
      <span className="min-[760px]:hidden">{phone}</span>
      <span className="max-[759px]:hidden">{laptop}</span>
    </>
  );
}
