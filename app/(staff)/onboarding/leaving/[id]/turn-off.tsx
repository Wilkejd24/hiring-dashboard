"use client";

// Turning off portal access from the offboarding: the same one press as on their page, asking nothing first.

import { useRouter } from "next/navigation";
import { button } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { turnOnAgain, useSetActive } from "@/components/onboarding/use-set-active";

export function TurnOff({ personId, label, look }: { personId: string; label: string; look: "primary" | "secondary" | "danger" }) {
  const router = useRouter();
  const [state, formAction, pending] = useSetActive((id) => {
    announceSaved("Portal access is off", { label: "Turn it back on", run: () => void turnOnAgain(id).then(() => router.refresh()) });
    router.refresh();
  });
  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      <input type="hidden" name="id" value={personId} />
      <input type="hidden" name="active" value="false" />
      <button type="submit" disabled={pending} className={`${button({ variant: look })} min-h-11`} data-testid="turn-off-access">
        {pending ? "Turning off…" : label}
      </button>
      {state && !state.ok ? <ErrorBox>{state.error.message}</ErrorBox> : null}
    </form>
  );
}

export function TurnOn({ personId }: { personId: string }) {
  const router = useRouter();
  const [state, formAction, pending] = useSetActive(() => {
    announceSaved("Portal access is on again");
    router.refresh();
  });
  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      <input type="hidden" name="id" value={personId} />
      <input type="hidden" name="active" value="true" />
      <button type="submit" disabled={pending} className={`${button({ variant: "secondary" })} min-h-11`}>
        {pending ? "Saving…" : "Turn it back on"}
      </button>
      {state && !state.ok ? <ErrorBox>{state.error.message}</ErrorBox> : null}
    </form>
  );
}
