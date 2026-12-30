"use client";

import { useActionState, useState } from "react";
import { button } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { Card } from "@/components/display/card";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import { announceSaved } from "@/components/display/saved-message";
import { setUserActiveAction, type UserFormState } from "../actions";
import { FormError } from "../fields";

// Story 26.1: turning someone's portal access off and on again, in one press. It reads nothing else first.

const fields = (id: string, active: boolean) => {
  const data = new FormData();
  data.set("id", id);
  data.set("active", String(active));
  return data;
};

/** The one call, with what to say after it. A failure is answered in the same shape as a refusal. */
async function setActive(data: FormData): Promise<NonNullable<UserFormState>> {
  const result = await setUserActiveAction(null, data).catch(() => null);
  return result ?? { ok: false, error: { code: "save_failed", message: COULD_NOT_SAVE } };
}

async function turnOnAgain(id: string) {
  const result = await setActive(fields(id, true));
  announceSaved(result.ok ? "Portal access is on again" : result.error.message);
}

function useSetActive(done: (id: string) => void) {
  return useActionState<UserFormState, FormData>(async (_previous, data) => {
    const result = await setActive(data);
    if (result.ok) done(String(data.get("id")));
    return result;
  }, null);
}

const error = (state: UserFormState) => <FormError>{state && !state.ok ? state.error.message : null}</FormError>;

/** One thing to do: what it is, what it does, and its button. */
function Row({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 max-[759px]:px-4">
      <p className="flex min-w-0 flex-1 basis-60 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-[13px] font-medium text-text-muted">{line}</span>
      </p>
      {children}
    </div>
  );
}

export function WhenTheyLeave({ id, firstName, isSelf }: { id: string; firstName: string; isSelf: boolean }) {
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
        <Row title="Turn off portal access" line="Signs you out everywhere at once. Your work stays, and another Portal admin can turn it back on.">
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
        </Row>
      ) : (
        <>
          <Row title="Turn off portal access" line="Signs them out everywhere at once. Their work stays, and you can turn it back on.">
            {form("Turn off now", "secondary")}
          </Row>
          {state && !state.ok ? <div className="px-5 pb-4 max-[759px]:px-4">{error(state)}</div> : null}
        </>
      )}
    </Card>
  );
}

export function PortalAccessOff({ id, since }: { id: string; since: string | null }) {
  const [state, formAction, pending] = useSetActive(() => announceSaved("Portal access is on again"));
  return (
    <Card bodyClassName="p-0" data-testid="portal-access">
      <Row title="Portal access is off" line={since ?? "They can’t sign in."}>
        <form action={formAction}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="active" value="true" />
          <button type="submit" disabled={pending} className={button({ variant: "secondary" })}>
            {pending ? "Saving…" : "Turn it back on"}
          </button>
        </form>
      </Row>
      {state && !state.ok ? <div className="px-5 pb-4 max-[759px]:px-4">{error(state)}</div> : null}
    </Card>
  );
}
