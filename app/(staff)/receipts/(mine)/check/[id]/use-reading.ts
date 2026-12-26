/** Has a receipt that waits to be read sent for reading, and keeps asking until it is. */

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReceiptView } from "@/data/access/receipts-add";
import { requestReading } from "@/components/receipts/queue";

/** Asks for the reading while the receipt waits for one, then shows what came back. */
export function useReading(view: ReceiptView) {
  const router = useRouter();
  const [stopped, setStopped] = useState(false);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (view.reading !== "pending" || !view.draft) return;
    let gone = false;
    let timer: number | undefined;
    const ask = async () => {
      const state = await requestReading(view.id);
      if (gone) return;
      if (state === "busy" || state === "pending") timer = window.setTimeout(() => void ask(), 2500);
      else if (state === null) setStopped(true);
      else router.refresh();
    };
    void ask();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [view.id, view.reading, view.draft, view.stamp, asked, router]);
  return {
    stopped,
    retry: async () => {
      setStopped(false);
      if (view.reading !== "pending") await requestReading(view.id);
      setAsked((n) => n + 1);
      router.refresh();
    },
  };
}
