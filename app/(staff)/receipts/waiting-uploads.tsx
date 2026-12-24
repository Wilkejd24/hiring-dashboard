"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/app/ui/card";
import { button } from "@/app/ui/styles";
import { QUEUE_CHANGED, remove, requestReading, send, waitingFor, type Waiting } from "./queue";

/**
 * The signed-in person's photos still on this phone, and the sending of them: when the page opens and when the
 * connection comes back (story 21.2). Another person's waiting photos are neither shown nor sent.
 */
export function WaitingUploads({ userId }: { userId: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Waiting[]>([]);

  const sendOne = useCallback(
    async (item: Waiting) => {
      const sent = await send(item);
      if (sent.state !== "sent") return;
      if (sent.read) void requestReading(item.receiptId).then(() => router.refresh());
      router.refresh();
    },
    [router],
  );

  useEffect(() => {
    const list = () => void waitingFor(userId).then(setItems);
    const flush = async () => {
      for (const item of await waitingFor(userId)) if (!item.error) await sendOne(item);
    };
    list();
    void flush();
    window.addEventListener(QUEUE_CHANGED, list);
    window.addEventListener("online", flush);
    window.addEventListener("offline", list);
    return () => {
      window.removeEventListener(QUEUE_CHANGED, list);
      window.removeEventListener("online", flush);
      window.removeEventListener("offline", list);
    };
  }, [userId, sendOne]);

  if (!items.length) return null;
  return (
    <section aria-labelledby="waiting-heading" className="flex flex-col gap-2">
      <h2 id="waiting-heading">Waiting to upload</h2>
      <Card>
        <ul className="divide-y divide-divider">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-testid="waiting-upload">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{item.files.length === 1 ? "A photo" : `${item.files.length} files`} on this phone</span>
                <span className={`block text-[13px] ${item.error ? "font-semibold text-danger-text" : "text-text-muted"}`}>{item.error ?? (navigator.onLine ? "Not uploaded yet. It uploads by itself." : "Uploads when you’re back online")}</span>
              </span>
              <button type="button" className={button({ variant: "secondary", size: "sm" })} onClick={() => void sendOne(item)}>
                Retry
              </button>
              <button
                type="button"
                className={button({ variant: "ghost", size: "sm" })}
                onClick={() => {
                  if (window.confirm("Remove this photo? It hasn’t been uploaded, so it will be gone.")) void remove(item.id);
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
