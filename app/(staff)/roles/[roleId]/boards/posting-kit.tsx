"use client";

import { useId } from "react";
import Link from "@/app/ui/link";
import { Card } from "@/app/ui/card";
import { link as linkClass } from "@/app/ui/styles";
import { CopyButton, CopyFailed, useCopy } from "./copy";

/** The role's fields as the kit copies them (E13-REQ-32). All of them are already public. */
export type KitFields = {
  title: string;
  location: string;
  employmentType: string | null;
  pay: string | null;
  applyBy: string | null;
  descriptionPlain: string;
  descriptionHtml: string;
};

type Missing = { href: string; text: string };

/** The one copy of what every board asks for. */
export function PostingKit({ roleId, listed, fields }: { roleId: string; listed: boolean; fields: KitFields }) {
  const setup = `/roles/${roleId}/setup?step=2`;
  return (
    <Card title="Posting kit" data-testid="posting-kit" bodyClassName="grid gap-4 p-4 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex min-w-0 flex-col divide-y divide-divider">
        <Field label="Title" value={fields.title} listed={listed} testId="kit-title" />
        <Field label="Location" value={fields.location} listed={listed} testId="kit-location" />
        <Field label="Job type" value={fields.employmentType} listed={listed} testId="kit-employment" missing={{ href: setup, text: "Set job type" }} />
        <Field label="Pay" value={fields.pay} listed={listed} testId="kit-pay" missing={{ href: setup, text: "Set pay" }} />
        <Field label="Apply by" value={fields.applyBy} listed={listed} testId="kit-applyby" missing={{ href: setup, text: "Set a date" }} />
      </div>
      <Description fields={fields} listed={listed} setup={setup} />
    </Card>
  );
}

function NotSet({ missing }: { missing?: Missing }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
      Not set.
      {missing ? (
        <Link href={missing.href} className={`${linkClass} inline-flex items-center max-[759px]:min-h-11`}>
          {missing.text}
        </Link>
      ) : null}
    </p>
  );
}

function Field({ label, value, listed, testId, missing }: { label: string; value: string | null; listed: boolean; testId: string; missing?: Missing }) {
  const { copied, failed, shown, copy } = useCopy(value ?? "");
  const id = useId();
  return (
    <div className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0" data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={id} className="eyebrow">
            {label}
          </p>
          {value === null ? (
            <NotSet missing={missing} />
          ) : (
            <div ref={shown} role="group" aria-labelledby={id} className="text-sm [overflow-wrap:anywhere]" data-testid={`${testId}-value`}>
              {value}
            </div>
          )}
        </div>
        {value === null ? null : <CopyButton copied={copied} onClick={() => void copy()} disabled={!listed} testId={`${testId}-copy`} label={label} />}
      </div>
      {failed ? <CopyFailed /> : null}
    </div>
  );
}

function Description({ fields, listed, setup }: { fields: KitFields; listed: boolean; setup: string }) {
  // One button: formatted and plain text go on the clipboard together; each board takes what it can.
  const { copied, failed, shown, copy } = useCopy(fields.descriptionPlain, fields.descriptionHtml || null);
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="kit-description">
      <div className="flex items-center justify-between gap-3">
        <p id={id} className="eyebrow">
          Description
        </p>
        {fields.descriptionPlain ? <CopyButton copied={copied} onClick={() => void copy()} disabled={!listed} testId="kit-description-copy" label="Description" /> : null}
      </div>
      {fields.descriptionPlain ? (
        <div
          ref={shown}
          role="group"
          aria-labelledby={id}
          tabIndex={0}
          className="max-h-60 min-h-32 flex-1 basis-32 overflow-y-auto whitespace-pre-wrap rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm [overflow-wrap:anywhere]"
          data-testid="kit-description-value"
        >
          {fields.descriptionPlain}
        </div>
      ) : (
        <NotSet missing={{ href: setup, text: "Add a description" }} />
      )}
      {failed ? <CopyFailed /> : null}
    </div>
  );
}
