"use client";

// The form that adds an account to a year's chart, or renames one.

import { useState } from "react";
import type { Account } from "@/data/access/receipts-setup";
import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER_MAX } from "@/data/receipts/model";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { addAccountAction, renameAccountAction } from "./actions";
import { label } from "./field-label";
import { Buttons } from "./form-buttons";
import { useSave } from "@/components/forms/use-save";

export function AccountForm({ year, account, close }: { year: number; account: Account | null; close: () => void }) {
  const [number, setNumber] = useState(account?.number ?? "");
  const [name, setName] = useState(account?.name ?? "");
  const [group, setGroup] = useState(account?.group ?? "");
  const { save, pending, error } = useSave();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ number, name, group }) && !pending, account ? "Discard your changes to this account?" : "Discard this unsaved account?");
  const described = (key: string) => ({ "aria-invalid": fields[key] ? true : undefined, "aria-describedby": fields[key] ? `account-${key}-error` : undefined });
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (account) save(() => renameAccountAction(account.id, { name, group }), "Account saved", close);
        else save(() => addAccountAction({ year, number, name, group }), "Account added", close);
      }}
    >
      {account ? null : (
        <div>
          <label htmlFor="account-number" className={label}>
            Number
          </label>
          <input id="account-number" inputMode="decimal" className={`${inputClass} max-w-40`} value={number} maxLength={ACCOUNT_NUMBER_MAX} onChange={(e) => setNumber(e.target.value)} {...described("number")} />
          <FieldError id="account-number-error" message={fields.number} />
        </div>
      )}
      <div>
        <label htmlFor="account-name" className={label}>
          Name
        </label>
        <input id="account-name" className={inputClass} value={name} maxLength={ACCOUNT_NAME_MAX} onChange={(e) => setName(e.target.value)} {...described("name")} />
        <FieldError id="account-name-error" message={fields.name} />
      </div>
      <div>
        <label htmlFor="account-group" className={label}>
          Group (optional)
        </label>
        <input id="account-group" className={inputClass} value={group} maxLength={ACCOUNT_GROUP_MAX} onChange={(e) => setGroup(e.target.value)} {...described("group")} />
        <FieldError id="account-group-error" message={fields.group} />
      </div>
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}
      <Buttons close={close} pending={pending} submit={account ? "Save" : "Add account"} />
    </form>
  );
}
