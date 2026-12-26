"use client";

// Fades out a copy of a dialog as it closes (story 19.14).

import { useLayoutEffect, useRef } from "react";
import { calm, copyOf, pin } from "./motion-pictures";

/** Inside a dialog's content: when that goes, a copy of the dialog fades out. React runs this before it takes it away. */
export function DialogLeaves() {
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const dialog = mark.current!.closest("dialog")!;
    // Opened again before the last one was gone: that one stops here.
    document.querySelectorAll("[data-staff] > [data-leave]").forEach((copy) => copy.remove());
    return () => {
      if (!dialog.open || calm()) return;
      const box = dialog.getBoundingClientRect();
      const copy = document.createElement("div");
      copy.className = `${dialog.className} overflow-hidden`;
      copy.append(...copyOf(dialog).childNodes);
      const typed = dialog.querySelectorAll<HTMLTextAreaElement | HTMLSelectElement>("textarea,select");
      copy.querySelectorAll<HTMLTextAreaElement | HTMLSelectElement>("textarea,select").forEach((el, i) => (el.value = typed[i]!.value));
      const behind = document.createElement("div");
      behind.className = "bg-backdrop";
      // Over the top bar and the tab bar too, as the dialog was.
      behind.style.zIndex = copy.style.zIndex = "60";
      pin(behind, { left: 0, top: 0, width: innerWidth, height: innerHeight });
      pin(copy, box);
      copy.scrollTop = dialog.scrollTop;
      if (dialog.dataset.from !== undefined) {
        copy.dataset.from = "";
        copy.style.transformOrigin = dialog.style.transformOrigin;
      }
    };
  }, []);
  return <span ref={mark} hidden />;
}
