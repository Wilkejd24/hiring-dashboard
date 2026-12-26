"use client";

import { useState, useTransition } from "react";
import { chipClass } from "@/components/display/chip";
import { ShieldCheck } from "@/components/icons/icons";
import { button, link } from "@/components/controls/styles";
import { settledAccess, type FullAccess, type HiringLevel } from "@/data/identity/permissions";
import { announceSaved, SavedMessage } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { inHandsAction, updateUserAction, type InHandsView, type SavedUser } from "../actions";
import { FormError, ModuleIcon } from "../fields";
import { isPortalAdmin, levelIndex, MODULE_LEVELS, withLevel, type LeveledModule } from "../module-levels";
import { goingOff, StillInHand, turnOffTitle } from "./turning-off";

const FAILED = "Couldn’t save. Check your connection and try again.";
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2.5 px-5 py-4 max-[759px]:px-4";

/** Story 19.1: what the admin should know about someone who no longer has Hiring. */
function savedWords(saved: SavedUser): string {
  const n = saved.upcomingInterviews;
  return [
    "Saved.",
    n ? `They are still on ${n === 1 ? "1 upcoming interview" : `${n} upcoming interviews`}, and get no more email about ${n === 1 ? "it" : "them"}.` : "",
    saved.connectedHiringCalendar ? "They connected the hiring calendar, and new interviews still go on it. Connect another account in Settings › Calendar." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Story 19.22: a level for each module, and the portal admin switch. Nothing is saved until Save changes. */
export function AccessForm({ id, firstName, access: stored, isSelf }: { id: string; firstName: string; access: FullAccess; isSelf: boolean }) {
  const [access, setAccess] = useState(stored);
  /** What the choices started from. New from the server, after a save or a change by someone else: start again from it. */
  const [was, setWas] = useState(stored);
  if (JSON.stringify(was) !== JSON.stringify(stored)) {
    setWas(stored);
    setAccess(stored);
  }
  /** What Hiring goes back to when the admin switch is turned off again. */
  const [hiring, setHiring] = useState<HiringLevel>(isPortalAdmin(stored) ? "hiring_manager" : (stored.appRole as HiringLevel));
  const [error, setError] = useState<string | null>(null);
  const [inHands, setInHands] = useState<InHandsView | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  /** On its way. Not while only looking up what is still in their hands: nothing is saved by that. */
  const [sending, setSending] = useState(false);
  useUnsavedGuard(useChanged(access, stored) && !sending, `Discard your changes to what ${firstName} can use?`);
  const admin = isPortalAdmin(access);
  const off = goingOff(stored, settledAccess(access));

  const save = async () => {
    const result = await updateUserAction(id, { access, was }).catch(() => null);
    setInHands(null);
    setSending(false);
    if (!result?.ok) return setError(result?.error.message ?? FAILED);
    const words = savedWords(result.data);
    announceSaved("Saved");
    setNote(words === "Saved." ? "" : words);
  };

  const submit = () => {
    setSending(off.length === 0);
    start(async () => {
      setError(null);
      setNote("");
      if (off.length === 0) return save();
      const found = await inHandsAction(id).catch(() => null);
      if (!found?.ok) return setError(found?.error.message ?? FAILED);
      setInHands(found.data);
    });
  };

  return (
    <>
      <form
        className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={pending} className="m-0 min-w-0 divide-y divide-divider border-0 p-0">
          <legend className="sr-only">What {firstName} can use</legend>
          {MODULE_LEVELS.map((m) => (
            <ModuleRow
              key={m.key}
              module={m}
              access={access}
              onChange={(value) => {
                setAccess(withLevel(access, m, value));
                if (m.key === "hiring") setHiring(value as HiringLevel);
              }}
            >
              {m.key === "receipts" && levelIndex(m, access) > 0 ? (
                <FinanceLine on={access.financeAccess} canTurnOn={!isSelf || stored.financeAccess} onChange={(financeAccess) => setAccess({ ...access, financeAccess })} />
              ) : null}
            </ModuleRow>
          ))}
        </fieldset>
        <div className={`${ROW} border-t border-border bg-surface-subtle`}>
          <div className="flex items-start gap-3">
            <ShieldCheck size={20} className="mt-0.5 shrink-0" />
            <div>
              <p id="portal-admin" className="text-[15px] font-semibold">
                Portal admin
              </p>
              <p id="portal-admin-line" className="text-[13px] font-medium text-text-muted">
                {admin ? "Has every module above. Also people, Home, the access log, exports and deleting for good." : "Everything above, plus people, Home, the access log, exports and deleting for good."}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            disabled={pending}
            aria-checked={admin}
            aria-labelledby="portal-admin"
            aria-describedby="portal-admin-line"
            onClick={() => setAccess({ ...access, appRole: admin ? hiring : "admin" })}
            className="flex min-h-11 min-w-14 shrink-0 cursor-pointer items-center justify-end border-0 bg-transparent p-0"
          >
            <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${admin ? "justify-end bg-accent" : "justify-start bg-border-strong"}`}>
              <span className="size-6 rounded-full bg-(--knob) shadow-card" />
            </span>
          </button>
        </div>
        <div className="flex flex-col gap-3 border-t border-divider bg-surface-subtle px-5 py-3.5 max-[759px]:px-4">
          <FormError>{error}</FormError>
          <button type="submit" disabled={pending} className={`${button()} self-start max-[759px]:self-stretch`}>
            {pending && !inHands ? "Saving…" : "Save changes"}
          </button>
          <p role="status" className={note ? "text-sm" : "sr-only"}>
            {note}
          </p>
        </div>
      </form>
      <Dialog open={inHands !== null} onClose={() => setInHands(null)} title={turnOffTitle(off, firstName)} testId="turn-off">
        {inHands ? (
          <div className="flex flex-col gap-3.5">
            <StillInHand off={off} firstName={firstName} found={inHands} />
            <div className="flex flex-wrap justify-end gap-2.5">
              <button type="button" className={button({ variant: "secondary" })} onClick={() => setInHands(null)}>
                Cancel
              </button>
              <button type="button" disabled={pending} className={button()} onClick={() => (setSending(true), start(save))}>
                {pending ? "Saving…" : `Turn off ${off.length === 1 ? off[0]!.title : `${off.length} modules`}`}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
      <SavedMessage />
    </>
  );
}

function ModuleRow({ module, access, onChange, children }: { module: LeveledModule; access: FullAccess; onChange: (value: string) => void; children: React.ReactNode }) {
  const at = levelIndex(module, access);
  const level = module.levels[at]!;
  const name = `level-${module.key}`;
  return (
    <div className={`${ROW} max-[759px]:grid-cols-1`} data-testid={name}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5">
          <ModuleIcon module={module.key} size={20} />
        </span>
        <div>
          <p className="text-[15px] font-semibold">{module.title}</p>
          <p id={`${name}-line`} aria-live="polite" className="text-[13px] font-medium text-text-muted">
            {level.line}
          </p>
          {children}
        </div>
      </div>
      {isPortalAdmin(access) ? (
        <span className={`${chipClass()} justify-self-start`}>{level.label}</span>
      ) : (
        <fieldset aria-describedby={`${name}-line`} className="m-0 flex min-w-0 gap-0.5 rounded-(--radius) border-0 bg-surface-sunken p-[3px]">
          <legend className="sr-only">{module.title}</legend>
          {module.levels.map((l, i) => (
            <label
              key={l.value}
              className={`relative flex min-h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-[calc(var(--radius)-3px)] px-3.5 text-center text-[13px] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent max-[759px]:min-h-11 max-[759px]:flex-auto max-[759px]:px-1.5 ${i === at ? "bg-accent text-on-accent shadow-card" : "text-text-muted hover:text-text"}`}
            >
              <input type="radio" name={name} value={l.value} checked={i === at} onChange={() => onChange(l.value)} className="absolute inset-0 m-0 size-full cursor-pointer opacity-0" />
              {l.label}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function FinanceLine({ on, canTurnOn, onChange }: { on: boolean; canTurnOn: boolean; onChange: (on: boolean) => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-[13px] font-medium text-text-muted" data-testid="finance-line">
      {on ? "Finance: on. Sees every receipt handed in, and marks them paid back." : "Finance: off"}
      {on || canTurnOn ? (
        <button type="button" aria-label={on ? "Turn off Finance" : "Turn on Finance"} onClick={() => onChange(!on)} className={`${link} cursor-pointer border-0 bg-transparent p-0 max-[759px]:min-h-11`}>
          {on ? "Turn off" : "Turn on"}
        </button>
      ) : (
        <span>Another admin can turn it on for you.</span>
      )}
    </p>
  );
}
