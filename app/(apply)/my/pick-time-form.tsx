"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { PickOffer } from "@/data/access/interview-pick-times";

const CHURCH_ZONE = "America/Chicago";
const NOTE_MAX = 500;

const button =
  "min-h-11 rounded-(--radius) border px-4 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} border-accent bg-accent text-white enabled:hover:bg-accent-hover`;
const secondary = `${button} border-border bg-surface text-text enabled:hover:border-border-strong`;

type Answer = { ok: boolean; error?: { code: string; message: string; fields?: Record<string, string> } };

const centralClock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_ZONE, hour: "numeric", minute: "2-digit" });
const centralLong = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_ZONE, weekday: "long", month: "long", day: "numeric" });

// The candidate's own zone is known only in the browser; the server render shows Central Time alone.
const subscribeNever = () => () => {};
const ownZone = (): string | null => {
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return own && own !== CHURCH_ZONE ? own : null;
};
const serverZone = (): string | null => null;

/** "Tue" and "9" for a church date `YYYY-MM-DD`, for the day strip. */
function stripParts(date: string): { weekday: string; day: string; month: string } {
  const [y, m, d] = date.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(at);
  return { weekday: f({ weekday: "short" }), day: f({ day: "numeric" }), month: f({ month: "short" }) };
}

/**
 * Epic 14, story 14.5 (E14-REQ-42..44): "Pick a time for your interview" on the applicant's own page.
 * A clean picker for a phone: days as a horizontal strip, times as chips for the chosen day, each shown in
 * the candidate's own time zone and in Central Time (the church's), and a confirm step. Posts JSON to
 * `/my/interview/<id>/pick`; the application is the cookie's, never one named here. "That time was just
 * taken" refreshes the page's times. "None of these work" sends an optional note of at most 500 characters.
 */
export function PickTimeForm({ offer }: { offer: PickOffer }) {
  const router = useRouter();
  const zone = useSyncExternalStore(subscribeNever, ownZone, serverZone);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [chosenBackup, setChosenBackup] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<{ first: string; backup: string | null } | null>(null);
  const [changing, setChanging] = useState(false);
  const [noneOpen, setNoneOpen] = useState(false);
  const [note, setNote] = useState("");
  const [noneSent, setNoneSent] = useState(offer.noneWorkSent);

  const day = useMemo(() => offer.days.find((d) => d.date === dayKey) ?? offer.days[0] ?? null, [offer.days, dayKey]);
  // A chosen time that a refresh has taken away is dropped.
  const still = (s: string | null) => (s && offer.days.some((d) => d.starts.includes(s)) ? s : null);
  const start = still(chosen);
  const backup = start ? still(chosenBackup) : null;
  // E15-REQ-10: a second choice is asked for whenever there is a second open time.
  const needBackup = offer.days.reduce((n, d) => n + d.starts.length, 0) >= 2;

  /** First tap: the first choice. Next: the backup. Tapping a chosen one again takes it off. */
  function toggle(s: string) {
    setError(null);
    if (s === start) {
      setChosen(backup);
      setChosenBackup(null);
    } else if (!start) setChosen(s);
    else setChosenBackup(s === backup ? null : s);
  }
  const own = useMemo(() => (zone ? new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : null), [zone]);
  const ownDay = useMemo(() => (zone ? new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "long", month: "long", day: "numeric" }) : null), [zone]);

  async function send(body: Record<string, unknown>): Promise<{ status: number; answer: Answer | null }> {
    const response = await fetch(`/my/interview/${offer.id}/pick`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, answer: (await response.json().catch(() => null)) as Answer | null };
  }

  async function confirm() {
    if (!start || (needBackup && !backup) || pending) return;
    setPending(true);
    setError(null);
    try {
      const { status, answer } = await send({ action: "pick", startsAt: start, backupStartsAt: backup });
      if (answer?.ok) {
        setBooked({ first: start, backup });
        setChanging(false);
        router.refresh();
        return;
      }
      if (status === 409) {
        // Taken, passed or no longer offered: show what is free now.
        setChosen(null);
        setChosenBackup(null);
        setError(answer?.error?.message ?? "That time was just taken. Pick another.");
        router.refresh();
        return;
      }
      setError(answer?.error?.message ?? "We couldn't send that request. Try again in a few minutes.");
    } catch {
      setError("We couldn't send that request. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function sendNone() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const { answer } = await send({ action: "none_work", note });
      if (answer?.ok) {
        setNoneSent(true);
        setNoneOpen(false);
        router.refresh();
        return;
      }
      setError(answer?.error?.fields?.note ?? answer?.error?.message ?? "We couldn't send that. Try again in a few minutes.");
    } catch {
      setError("We couldn't send that. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const both = (iso: string) => {
    const at = new Date(iso);
    return `${centralLong.format(at)} at ${centralClock.format(at)} Central Time${own && ownDay ? ` (${ownDay.format(at)}, ${own.format(at)} your time)` : ""}`;
  };

  // Requested (here just now, or from the server): nothing is booked until the church confirms.
  const requested = booked ?? (offer.requested && !offer.requested.passed ? { first: offer.requested.startsAt, backup: offer.requested.backupStartsAt } : null);
  if (requested && !changing) {
    return (
      <section className="rounded-(--radius-lg) border border-border border-l-4 border-l-text-muted bg-success-bg p-5 shadow-card" role="status" data-testid="pick-requested">
        <h2 className="text-xl">Requested · waiting for confirmation</h2>
        <p className="mt-2 text-base">{requested.backup ? "First choice" : "Requested"}: {both(requested.first)}.</p>
        {requested.backup ? <p className="mt-1 text-base">Backup: {both(requested.backup)}.</p> : null}
        <p className="mt-1 text-sm text-text-muted">We&apos;ll confirm by email. You can change your request until then.</p>
        <button type="button" className={`${secondary} mt-3`} onClick={() => { setBooked(null); setChosen(null); setChosenBackup(null); setChanging(true); }} data-testid="pick-change">
          Change my request
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby={`pick-${offer.id}`} data-testid="pick-time">
      <h2 id={`pick-${offer.id}`} className="text-xl">
        Pick a time for your interview
      </h2>
      <p className="mt-2 text-base">
        {offer.title} · {offer.lengthMinutes} minutes
      </p>
      <p className="text-sm text-text-muted">{offer.where}</p>
      {offer.note ? <p className="mt-2 whitespace-pre-wrap break-words text-base">{offer.note}</p> : null}

      {offer.requested?.passed ? (
        <p className="mt-4 text-base font-semibold" data-testid="requested-passed">
          The time you asked for has passed. Please pick again.
        </p>
      ) : null}

      {error ? (
        <div role="alert" className="mt-4 rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm font-semibold" data-testid="pick-error">
          {error}
        </div>
      ) : null}

      {offer.unavailable ? (
        <p className="mt-4 text-base" data-testid="pick-unavailable">
          Times can&apos;t be shown right now. We&apos;ll send new ones.
        </p>
      ) : offer.days.length === 0 ? (
        <p className="mt-4 text-base" data-testid="pick-none-left">
          {offer.offerMode === "slots" ? "These times have passed. We'll send new ones." : "There are no open times right now. We'll send new ones."}
        </p>
      ) : (
        <div className="mt-4">
          {needBackup ? (
            <p className="mb-2 text-base font-semibold" role="status" data-testid="pick-step">
              {!start ? "Pick your first choice." : !backup ? "Now pick a backup time, in case the first doesn't work." : "Check your two times below."}
            </p>
          ) : null}
          <p className="mb-2 text-sm text-text-muted">Days are in Central Time{zone ? `. Times show in your time zone (${zone.replaceAll("_", " ")}) and Central Time.` : "."}</p>
          <div role="group" aria-label="Choose a day" className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2" data-testid="pick-days">
            {offer.days.map((d) => {
              const p = stripParts(d.date);
              const on = day?.date === d.date;
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-pressed={on}
                  data-testid="pick-day"
                  onClick={() => setDayKey(d.date)}
                  className="flex min-h-16 min-w-16 shrink-0 snap-start flex-col items-center justify-center rounded-(--radius) border border-border bg-surface px-3 text-text hover:border-border-strong aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-chip-bg"
                >
                  <span className="text-xs font-semibold uppercase text-text-muted">{p.weekday}</span>
                  <span className="text-lg font-semibold tabular-nums">{p.day}</span>
                  <span className="text-xs text-text-muted">{p.month}</span>
                </button>
              );
            })}
          </div>
          {day ? (
            <>
              <p className="mb-2 mt-3 text-sm font-semibold">{day.label}</p>
              <div className="flex flex-wrap gap-2" data-testid="pick-times">
                {day.starts.map((s) => {
                  const at = new Date(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={start === s || backup === s}
                      data-testid="pick-time-chip"
                      onClick={() => toggle(s)}
                      className="flex min-h-11 min-w-[7.5rem] flex-col items-center justify-center rounded-(--radius) border border-border bg-surface px-3 py-1 text-text hover:border-border-strong aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-chip-bg"
                    >
                      <span className="text-base font-semibold tabular-nums">{own ? own.format(at) : `${centralClock.format(at)} CT`}</span>
                      {own ? <span className="text-xs text-text-muted tabular-nums">{centralClock.format(at)} Central</span> : null}
                      {start === s ? <span className="text-xs font-semibold">First choice</span> : backup === s ? <span className="text-xs font-semibold">Backup</span> : null}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          {start ? (
            <div className="mt-4 rounded-(--radius) border border-border bg-surface-subtle p-4" data-testid="pick-confirm">
              <p className="text-base font-semibold">{needBackup ? "Your times" : "Request this time"}</p>
              <p className="mt-1 text-base">
                {needBackup ? "First choice: " : ""}
                {both(start)}
              </p>
              {backup ? <p className="mt-1 text-base">Backup: {both(backup)}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={pending || (needBackup && !backup)} onClick={confirm} data-testid="pick-confirm-button">
                  {pending ? "Sending…" : needBackup ? "Request these times" : "Request this time"}
                </button>
                <button type="button" className={secondary} disabled={pending} onClick={() => { setChosen(null); setChosenBackup(null); }}>
                  Start over
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {offer.requested ? null : (
      <div className="mt-5 border-t border-border pt-4">
        {noneSent ? (
          <p className="text-base" role="status" data-testid="none-sent">
            Thanks. We&apos;ve let the church know none of these work. We&apos;ll send new times.
          </p>
        ) : noneOpen ? (
          <div className="flex flex-col gap-2" data-testid="none-form">
            <label htmlFor={`none-note-${offer.id}`} className="text-sm font-semibold">
              Tell us what would work (optional)
            </label>
            <textarea
              id={`none-note-${offer.id}`}
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="block w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text hover:border-border-strong focus:border-brand"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={pending} onClick={sendNone} data-testid="none-send">
                {pending ? "Sending…" : "Send"}
              </button>
              <button type="button" className={secondary} disabled={pending} onClick={() => setNoneOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={`${secondary} w-full sm:w-auto`} onClick={() => setNoneOpen(true)} data-testid="none-work">
            None of these work
          </button>
        )}
      </div>
      )}
    </section>
  );
}
