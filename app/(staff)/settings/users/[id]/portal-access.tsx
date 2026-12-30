"use client";

import { useState } from "react";
import { button } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { ActionRow } from "@/components/display/action-row";
import { Card } from "@/components/display/card";
import { announceSaved } from "@/components/display/saved-message";
import { turnOnAgain, useSetActive } from "@/components/onboarding/use-set-active";
import type { UserFormState } from "../actions";
import { FormError } from "../fields";

// Story 26.1: turning someone's portal access off and on again, in one press. It reads nothing else first.

const error = (state: UserFormState) => <FormError>{state && !state.ok ? state.error.message : null}</FormError>;

/** `children`: their offboarding's row (story 26.4). No one has one for themselves. */
export function WhenTheyLeave({ id, firstName, isSelf, children }: { id: string; firstName: string; isSelf: boolean; children?: React.ReactNode }) {
  const [state, formAction, pending] = useSetActive((done) => announceSaved("Portal access is off", { label: "Turn it back on", run: () => void turnOnAgain(done) }));
  const [asking, setAsking] = useState(false);
  const form = (label: string, variant: "primary" | "secondary") => (
    <form action={formAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value="false" />
      <button type="submit" disabled={pending} className={button({ variant })}>
        {pending ? "Turning off…" : label}
      </button>
    </form>
  );
  return (
    <Card title={isSelf ? "When you leave" : `When ${firstName} leaves`} bodyClassName="p-0" data-testid="portal-access">
      {isSelf ? (
        <ActionRow title="Turn off portal access" line="Signs you out everywhere at once. Your work stays, and another Portal admin can turn it back on.">
          <button type="button" className={button({ variant: "secondary" })} onClick={() => setAsking(true)}>
            Turn off my access
          </button>
          <Dialog open={asking} onClose={() => setAsking(false)} title="Turn off your access?">
            <p className="text-sm">You are signed out at once, and can’t turn it back on yourself.</p>
            <div className="mt-3">{error(state)}</div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className={button({ variant: "ghost" })} onClick={() => setAsking(false)}>
                Cancel
              </button>
              {form("Turn off my access", "primary")}
            </div>
          </Dialog>
        </ActionRow>
      ) : (
        <>
          <ActionRow title="Turn off portal access" line="Signs them out everywhere at once. Their work stays, and you can turn it back on.">
            {form("Turn off now", "secondary")}
          </ActionRow>
          {state && !state.ok ? <div className="px-5 pb-4 max-[759px]:px-4">{error(state)}</div> : null}
          {children ? <div className="border-t border-divider">{children}</div> : null}
        </>
      )}
    </Card>
  );
}

export function PortalAccessOff({ id, since }: { id: string; since: string | null }) {
  const [state, formAction, pending] = useSetActive(() => announceSaved("Portal access is on again"));
  return (
    <Card bodyClassName="p-0" data-testid="portal-access">
      <ActionRow title="Portal access is off" line={since ?? "They can’t sign in."}>
        <form action={formAction}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="active" value="true" />
          <button type="submit" disabled={pending} className={button({ variant: "secondary" })}>
            {pending ? "Saving…" : "Turn it back on"}
          </button>
        </form>
      </ActionRow>
      {state && !state.ok ? <div className="px-5 pb-4 max-[759px]:px-4">{error(state)}</div> : null}
    </Card>
  );
}
