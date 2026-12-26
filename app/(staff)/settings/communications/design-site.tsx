"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import { button, input } from "@/components/controls/styles";
import { DESIGN_URL_MAX } from "@/data/communications/model";
import { useSave } from "../../communications/use-save";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { setDesignUrlAction } from "./actions";

/** Story 22.2: where the design team takes requests. Empty hides the button on the design card and brief. */
export function DesignSite({ url }: { url: string }) {
  const [value, setValue] = useState(url);
  const [kept, setKept] = useState(url);
  const { save, pending, error } = useSave();
  useUnsavedGuard(value.trim() !== kept.trim() && !pending, "Discard your changes to this address?");
  return (
    <Card>
      <form
        className="flex max-w-[60ch] flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(() => setDesignUrlAction(value), "Saved", () => setKept(value));
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Address of the design team’s form
          <input type="url" className={`${input} min-h-11 text-base`} value={value} maxLength={DESIGN_URL_MAX} placeholder="https://" onChange={(e) => setValue(e.target.value)} />
        </label>
        <p className="text-sm text-text-muted">A button on each brief opens it. Nothing is sent there by itself. Leave it empty to hide the button.</p>
        {error ? <ErrorBox>{error.fields.designUrl ?? error.message}</ErrorBox> : null}
        <button type="submit" className={`${button()} self-start`} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </Card>
  );
}
