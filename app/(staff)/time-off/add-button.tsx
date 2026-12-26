"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";

const AddSheet = dynamic(() => import("./add-sheet").then((m) => m.AddSheet));

export function AddButton({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  return (
    <>
      <button
        type="button"
        className={button({ variant: "secondary" })}
        onClick={() => {
          setUsed(true);
          setOpen(true);
        }}
      >
        <Plus size={16} />
        Add for someone
      </button>
      {used ? <AddSheet open={open} today={today} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
