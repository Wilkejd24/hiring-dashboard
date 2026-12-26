"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { AddForm, type Given, type Start } from "./add-form";

// The window for adding straight to the plan, and the buttons that open it.

const Opener = createContext<(start: Start) => void>(() => {});

/** Story 22.11: one window for adding straight to the plan, opened by any AddButton inside. */
export function AddWindow({ children, ...given }: Given & { children: React.ReactNode }) {
  const [start, setStart] = useState<Start | null>(null);
  const open = useCallback((s: Start) => setStart(s), []);
  const close = () => setStart(null);
  return (
    <Opener.Provider value={open}>
      {children}
      <Dialog open={start !== null} onClose={close} title="Add to the plan" testId="add-window">
        {start ? <AddForm {...given} start={start} close={close} /> : null}
      </Dialog>
    </Opener.Provider>
  );
}

export function AddButton({ from }: { from?: string }) {
  const open = useContext(Opener);
  return (
    <button type="button" className={`${button()} min-h-11 px-5 text-base max-[759px]:flex-1`} onClick={() => open({ from })} data-opens>
      <Plus size={18} />
      Add
    </button>
  );
}

/** An empty spot on the calendar. */
export function AddSpot({ channel, from, week }: { channel: string; from: string; week: string }) {
  const open = useContext(Opener);
  return (
    <button
      type="button"
      className="flex min-h-9 w-full cursor-pointer items-center gap-1 rounded-md border border-dashed border-border-strong bg-transparent px-2 py-1.5 text-xs font-semibold text-accent hover:bg-accent-soft"
      onClick={() => open({ channel, from })}
      data-opens
    >
      <Plus size={14} />
      Add<span className="sr-only">: {channel}, {week}</span>
    </button>
  );
}
