"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { requestReading, send, waitingFor } from "@/components/receipts/queue";

/**
 * Sends the signed-in person's photos still on this phone from whatever page is open (story 21.12, item 9), as the old
 * app did: when the portal opens, on each page after that, and when the connection comes back. It shows nothing; the
 * list of what waits, with Retry and Remove, is `waiting-uploads.tsx`. Another person's photos are never sent.
 */
export function UploadSender({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  // Only Home and Receipts show what arrived. Elsewhere nothing is read again under somebody's typing.
  const shows = useRef(false);
  useEffect(() => {
    shows.current = pathname === "/" || pathname.startsWith("/receipts");
  }, [pathname]);

  useEffect(() => {
    const refresh = () => {
      if (shows.current) router.refresh();
    };
    const flush = async () => {
      for (const item of await waitingFor(userId)) {
        // One the server turned down waits for the person.
        if (item.error) continue;
        const sent = await send(item);
        if (sent.state !== "sent") continue;
        if (sent.read) void requestReading(item.receiptId).then(refresh);
        refresh();
      }
    };
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [userId, router, pathname]);

  return null;
}
