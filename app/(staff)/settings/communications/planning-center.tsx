"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import { button, input } from "@/components/controls/styles";
import type { PlanningCenterSetup } from "@/data/access/communications-calendar";
import { longDayYear } from "@/data/communications/days";
import { useSave } from "../../communications/use-save";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { connectPlanningCenterAction, disconnectPlanningCenterAction } from "./actions";

const KEYS_PAGE = "https://api.planningcenteronline.com/personal_access_tokens";
const blank = { id: "", secret: "" };

/** Story 22.9: the key goes in once and is never shown again. */
export function PlanningCenter({ setup }: { setup: PlanningCenterSetup }) {
  const [value, setValue] = useState(blank);
  const [replacing, setReplacing] = useState(false);
  const [asking, setAsking] = useState(false);
  const { save, pending, error, fixed } = useSave();
  const { connection } = setup;
  const connected = connection !== null && !connection.refused;
  useUnsavedGuard((!connected || replacing) && value.id + value.secret !== "" && !pending, "Discard this unsaved key?");

  if (!setup.ready) return <Card>The portal can’t keep a connection safely yet. Ask whoever looks after it to finish setting it up.</Card>;

  if (connection && !connection.refused && !replacing)
    return (
      <Card>
        <div className="flex flex-col gap-3">
          <p className="m-0 font-semibold">Connected</p>
          <p className="m-0 text-sm text-text-muted">
            By {connection.by} on {longDayYear(connection.at)}. Events last read {connection.readAt}. They are read again when someone opens the calendar, at most every half hour.
          </p>
          {error ? <ErrorBox>{error.message}</ErrorBox> : null}
          {asking ? (
            <div role="group" aria-label="Disconnect" className="flex flex-col gap-2">
              <p className="m-0 text-sm">Its events will leave the calendar. Requests made from them stay.</p>
              <div className="flex gap-2">
                <button type="button" className={button({ variant: "danger" })} disabled={pending} onClick={() => save(disconnectPlanningCenterAction, "Disconnected", () => setAsking(false))}>
                  Yes, disconnect
                </button>
                <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={() => setAsking(false)}>
                  Keep
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button({ variant: "secondary" })} onClick={() => setReplacing(true)}>
                Use a new key
              </button>
              <button type="button" className={button({ variant: "secondary" })} onClick={() => setAsking(true)}>
                Disconnect
              </button>
            </div>
          )}
        </div>
      </Card>
    );

  return (
    <Card>
      <form
        className="flex max-w-[60ch] flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save(() => connectPlanningCenterAction(value), "Connected", () => {
            setValue(blank);
            setReplacing(false);
          });
        }}
      >
        {connection?.refused ? (
          <p role="status" className="m-0 rounded-(--radius) bg-warning-bg px-4 py-3 text-sm font-semibold text-warning-text">
            Planning Center stopped accepting the key we had. Make a new one below.
          </p>
        ) : null}
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm">
          <li>
            Sign in to Planning Center and open{" "}
            <a href={KEYS_PAGE} target="_blank" rel="noreferrer" className="font-semibold text-accent">
              its access keys page
            </a>
            .
          </li>
          <li>Under Personal Access Tokens, make a new one. Name it “Staff portal”.</li>
          <li>Copy the Client ID and the Secret it shows, and paste them here.</li>
        </ol>
        <p className="m-0 text-sm text-text-muted">The key can do whatever the account it came from can do. An account that can only see the calendar is the safest one to use.</p>
        {(
          [
            ["id", "Client ID", "text"],
            ["secret", "Secret", "password"],
          ] as const
        ).map(([key, label, type]) => (
          <label key={key} className="flex flex-col gap-1 text-sm font-semibold">
            {label}
            <input
              type={type}
              className={`${input} min-h-11 text-base`}
              value={value[key]}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={error?.fields[key] ? true : undefined}
              onChange={(e) => {
                fixed(key);
                setValue((was) => ({ ...was, [key]: e.target.value }));
              }}
            />
            {error?.fields[key] ? (
              <span role="alert" className="text-[13px] text-danger-text">
                {error.fields[key]}
              </span>
            ) : null}
          </label>
        ))}
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
        <div className="flex gap-2">
          <button type="submit" className={`${button()} min-h-11`} disabled={pending}>
            {pending ? "Connecting…" : "Connect"}
          </button>
          {replacing ? (
            <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} onClick={() => (setReplacing(false), setValue(blank))}>
              Keep the one we have
            </button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
