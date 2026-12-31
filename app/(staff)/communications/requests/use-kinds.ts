"use client";

import { useEffect, useRef, useState } from "react";
import { ALONE, type Need } from "@/data/communications/kinds";
import type { Change } from "./ask-fields";

/** Story 22.16: picking, adding and taking off kinds, and where the page goes after each. */
export function useKinds(needs: Need[], answer: Change) {
  const [picking, setPicking] = useState(needs.length === 0);
  const title = useRef<HTMLHeadingElement>(null);
  const [goTo, setGoTo] = useState<{ need?: Need; button?: Need } | null>(null);

  useEffect(() => {
    if (!goTo) return;
    const form = title.current?.closest("form");
    if (goTo.need) {
      const section = form?.querySelector<HTMLElement>(`[data-testid="need-${goTo.need}"]`);
      section?.scrollIntoView({ block: "start" });
      section?.querySelector<HTMLElement>("input:not([type=file]), textarea")?.focus({ preventScroll: true });
    } else if (goTo.button) form?.querySelector<HTMLElement>(`[data-testid="add-${goTo.button}"]`)?.focus();
    else {
      window.scrollTo(0, 0);
      title.current?.focus({ preventScroll: true });
    }
  }, [goTo]);

  return {
    picking: picking || needs.length === 0,
    title,
    change: () => {
      setPicking(true);
      setGoTo({});
    },
    /** The kinds added stay, unless either is one that is asked for by itself. */
    pick: (need: Need) => {
      answer("needs", (was) => {
        const added = was.needs.slice(1).filter((n) => n !== need && !ALONE.includes(n));
        return { needs: ALONE.includes(need) ? [need] : [need, ...added], first: need };
      });
      setPicking(false);
      setGoTo({});
    },
    add: (need: Need) => {
      answer("needs", (was) => ({ needs: [...was.needs, need] }));
      setGoTo({ need });
    },
    takeOff: (need: Need) => {
      answer("needs", (was) => ({ needs: was.needs.filter((n) => n !== need) }));
      setGoTo({ button: need });
    },
  };
}
