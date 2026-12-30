"use client";

// Story 26.10: a Portal admin says which portal account is the new hire's. Nothing is tied by itself.

import { useState } from "react";
import { inputClass, secondaryButton, textButton } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { GivenView } from "@/data/hiring/onboarding-given-view";
import { tieAccountAction } from "./given-actions";

export function PortalAccount({ applicationId, first, account, choices }: { applicationId: string; first: string; account: GivenView["account"]; choices: NonNullable<GivenView["choices"]> }) {
  const [userId, setUserId] = useState(account?.id ?? "");
  const { save, pending, error } = useSave();
  const changed = useChanged(userId, account?.id ?? "");
  useUnsavedGuard(changed && !pending, "Discard the account you chose?");
  const tie = (id: string) => save(() => tieAccountAction(applicationId, id || null), "Saved", () => {});
  const same = account ? undefined : choices.accounts.find((a) => a.id === choices.sameEmailId);
  // An account that has since been turned off stays listed, so the box never shows the wrong name.
  const listed = account && !choices.accounts.some((a) => a.id === account.id) ? [account, ...choices.accounts] : choices.accounts;

  return (
    <div className="flex flex-col gap-2 border-t border-divider pt-3" data-testid="portal-account">
      <label htmlFor="portal-account" className="text-sm font-semibold">
        {first}’s portal account
      </label>
      {same ? (
        <p className="m-0 text-sm">
          {same.name} has the same email address.{" "}
          <button type="button" className={textButton} disabled={pending} onClick={() => tie(same.id)}>
            That’s {first}
          </button>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <select id="portal-account" className={`${inputClass} min-w-0 flex-1`} value={userId} disabled={pending} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Not chosen yet</option>
          {listed.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.email}
            </option>
          ))}
        </select>
        {changed ? (
          <button type="button" className={`${secondaryButton} min-h-11`} disabled={pending} onClick={() => tie(userId)}>
            Save
          </button>
        ) : null}
      </div>
      <p className="m-0 text-sm text-text-muted">{account ? "Choose another to correct a mistake." : "Until you choose, what we gave waits here with their onboarding."}</p>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </div>
  );
}
