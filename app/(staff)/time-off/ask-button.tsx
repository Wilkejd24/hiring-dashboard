"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";

/** The sheet with the month: its code is fetched when it is first opened, so Home does not carry it. */
const AskSheet = dynamic(() => import("./ask-sheet").then((m) => m.AskSheet));

export function AskButton({ today, own = false, label, plus = false, primary = false, onSent, className = "" }: { today: string; /** The approver: what they put in is a yes. */ own?: boolean; label: string; plus?: boolean; primary?: boolean; onSent?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const from = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={from}
        type="button"
        className={`${button({ variant: primary ? "primary" : "secondary" })} ${className}`}
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        {plus ? <Plus size={16} /> : null}
        {label}
      </button>
      {used ? (
        <AskSheet
          open={open}
          today={today}
          own={own}
          onClose={() => setOpen(false)}
          onSent={onSent}
        />
      ) : null}
    </>
  );
}
