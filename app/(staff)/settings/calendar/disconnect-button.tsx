"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { button } from "@/components/controls/styles";
import { disconnectCalendarAction } from "./actions";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

/** E14-REQ-05: Disconnect, with a confirmation. Interviews already made are not changed. */
export function DisconnectButton() {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
    requestAnimationFrame(() => opener.current?.focus());
  }

  function confirm() {
    setError(null);
    start(async () => {
      try {
        const result = await disconnectCalendarAction();
        if (!result.ok) return setError(result.error.message);
        setOpen(false);
        announceSaved("Calendar disconnected");
        router.replace("/settings/calendar");
        router.refresh();
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <button ref={opener} type="button" className={secondaryButton} onClick={() => setOpen(true)}>
        Disconnect
      </button>
      <Dialog open={open} onClose={close} title="Disconnect Google Calendar?" testId="disconnect-calendar-dialog">
        <div className="flex flex-col gap-4">
          <p className="text-base">The app stops using this calendar and asks Google to forget the connection. Interviews already made stay as they are, but changes to them won&apos;t reach Google.</p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondaryButton} onClick={close} disabled={pending}>
              Keep connected
            </button>
            <button type="button" className={button({ variant: "danger" })} onClick={confirm} disabled={pending}>
              {pending ? "Disconnecting…" : "Disconnect calendar"}
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
