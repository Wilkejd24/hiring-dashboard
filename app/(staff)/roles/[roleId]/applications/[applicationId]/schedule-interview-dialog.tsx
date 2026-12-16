"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type { ScheduleData } from "@/src/access/interviews";
import { CHURCH } from "@/src/core/church";
import { formatChurchClock, overlapsBusy, suggestSlots, wallToUtc } from "@/src/hiring/slots";
import { bookInterviewAction, loadScheduleDataAction } from "./interview-actions";
import { OfferTimesFields } from "./offer-times-fields";
import { offerInterviewAction } from "./offer-actions";
import { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN, OFFER_WINDOW_DEFAULT } from "@/src/hiring/offer-model";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";

type PlaceKind = "meet" | "in_person" | "phone" | "video";
const WHERE_LABEL: Record<PlaceKind, string> = { meet: "Google Meet", in_person: "In person", phone: "Phone", video: "Video link" };
const SHOWN_PER_DAY = 3;

const churchAddress = () => {
  const a = CHURCH.address;
  return `${a.street}, ${a.locality}, ${a.region} ${a.postalCode}`;
};

type Failure = { kind: "busy" | "unavailable" | "reconnect" | "other"; message: string } | null;

/**
 * Epic 14, story 14.2 (E14-REQ-10..15): Schedule interview. Suggested times come
 * from the connected calendar's free/busy (read when the dialog opens) and the
 * scheduling settings, through the pure `suggestSlots`. Times are church time,
 * labelled "Central Time". Without a connected calendar, or after Google fails,
 * the same booking goes out as emailed calendar files.
 */
export function ScheduleInterviewDialog({
  open,
  onClose,
  applicationId,
  stageName,
  candidateName,
  hasEmail,
  offerAgain,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  stageName: string;
  candidateName: string;
  hasEmail: boolean;
  /** Story 14.5: offer new times for this Offered interview (pick mode only). */
  offerAgain?: { interviewId: string };
}) {
  return (
    <Dialog open={open} onClose={onClose} title={offerAgain ? "Offer new times" : "Schedule interview"} testId={offerAgain ? "offer-again-dialog" : "schedule-interview-dialog"}>
      {open ? <ScheduleForm applicationId={applicationId} stageName={stageName} candidateName={candidateName} hasEmail={hasEmail} onClose={onClose} offerAgain={offerAgain} /> : null}
    </Dialog>
  );
}

function ScheduleForm({
  applicationId,
  stageName,
  candidateName,
  hasEmail,
  onClose,
  offerAgain,
}: {
  applicationId: string;
  stageName: string;
  candidateName: string;
  hasEmail: boolean;
  onClose: () => void;
  offerAgain?: { interviewId: string };
}) {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const [title, setTitle] = useState(stageName);
  const [length, setLength] = useState("60");
  const [placeKind, setPlaceKind] = useState<PlaceKind>("in_person");
  const [places, setPlaces] = useState<Record<"in_person" | "phone" | "video", string>>({ in_person: churchAddress(), phone: "", video: "" });
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [slot, setSlot] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [emailMode, setEmailMode] = useState(false);
  const [force, setForce] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [reload, setReload] = useState(0);
  const [initialized, setInitialized] = useState(false);
  // Story 14.5: "Let <first name> pick a time" offers times instead of booking one.
  const [pickMode, setPickMode] = useState(Boolean(offerAgain));
  const [offerMode, setOfferMode] = useState<"open" | "slots">("slots");
  const [windowDays, setWindowDays] = useState<number>(OFFER_WINDOW_DEFAULT);
  const [offerSlots, setOfferSlots] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadScheduleDataAction(applicationId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoadError(result.error.message);
          return;
        }
        setData(result.data);
        setLoadError(null);
        if (!initialized) {
          setInitialized(true);
          setLength(String(result.data.settings.lengthMinutes));
          setPlaceKind(result.data.connected ? "meet" : "in_person");
          setChosen(new Set([result.data.ownerId]));
          setCustom(!result.data.connected);
          setOfferMode(result.data.connected ? "open" : "slots");
        } else {
          setChosen((current) => new Set([...current, result.data.ownerId]));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError("Couldn't open the scheduler. Check your connection and try again.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId, reload]);

  const connected = Boolean(data?.connected) && !emailMode;
  const lengthMinutes = Number(length);
  const lengthOk = Number.isInteger(lengthMinutes) && lengthMinutes >= 15 && lengthMinutes <= 240;
  const busy = useMemo(() => data?.busy?.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })) ?? null, [data]);
  const days = useMemo(
    () => (data && connected && busy && lengthOk ? suggestSlots({ now, busy, settings: data.settings, lengthMinutes }) : []),
    [data, connected, busy, lengthOk, lengthMinutes, now],
  );

  // The chosen start: a suggestion, or a typed date and time (15-minute steps).
  const customStart = useMemo(() => {
    if (!custom || !date || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(":").map(Number);
    return wallToUtc(date, h * 60 + m);
  }, [custom, date, time]);
  const start = custom ? customStart : slot ? new Date(slot) : null;
  const end = start && lengthOk ? new Date(start.getTime() + lengthMinutes * 60_000) : null;
  const busyThen = Boolean(connected && busy && start && end && overlapsBusy(start, end, busy));

  const whereOptions: PlaceKind[] = connected ? ["meet", "in_person", "phone"] : ["in_person", "phone", "video"];
  const activeKind = whereOptions.includes(placeKind) ? placeKind : whereOptions[0];
  const readyToBook = hasEmail && data !== null && start !== null && lengthOk && title.trim() !== "";
  const firstName = candidateName.trim().split(/\s+/)[0] ?? candidateName;
  const readyToOffer =
    hasEmail && data !== null && lengthOk && title.trim() !== "" && (offerMode === "open" ? data.connected : offerSlots.length >= OFFER_SLOTS_MIN && offerSlots.length <= OFFER_SLOTS_MAX);

  function offer() {
    setFailure(null);
    setFields({});
    startTransition(async () => {
      let result;
      try {
        result = await offerInterviewAction(applicationId, {
          title,
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerIds: [...chosen],
          offerMode,
          windowDays,
          slots: offerMode === "slots" ? offerSlots : [],
          ...(offerAgain ? { interviewId: offerAgain.interviewId } : {}),
        });
      } catch {
        setFailure({ kind: "other", message: "Couldn't send the times. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        announceSaved("Times sent");
        onClose();
        return;
      }
      setFields(result.error.fields ?? {});
      setFailure({ kind: "other", message: result.error.message });
    });
  }

  function book(options: { mode: "google" | "ics"; force: boolean }) {
    if (!start) return;
    setFailure(null);
    setFields({});
    startTransition(async () => {
      let result;
      try {
        result = await bookInterviewAction(applicationId, {
          title,
          startsAt: start.toISOString(),
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerIds: [...chosen],
          mode: options.mode,
          force: options.force,
        });
      } catch {
        setFailure({ kind: "other", message: "Couldn't schedule the interview. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        announceSaved("Interview booked");
        onClose();
        return;
      }
      const code = result.error.code;
      if (code === "busy") {
        setForce(true);
        setFailure({ kind: "busy", message: "You're busy then." });
        setReload((n) => n + 1);
      } else if (code === "google_unavailable") setFailure({ kind: "unavailable", message: "Google Calendar didn't respond." });
      else if (code === "google_reconnect") setFailure({ kind: "reconnect", message: result.error.message });
      else {
        setFields(result.error.fields ?? {});
        setFailure({ kind: "other", message: result.error.message });
      }
    });
  }

  function useEmailInvites() {
    setEmailMode(true);
    setFailure(null);
    if (placeKind === "meet") setPlaceKind("in_person");
    setCustom(true);
    if (start) {
      // Keep the chosen time: typed into the date and time boxes in church time.
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(start);
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
      setDate(`${get("year")}-${get("month")}-${get("day")}`);
      setTime(`${get("hour")}:${get("minute")}`);
    }
  }

  const lockedId = data ? (emailMode ? data.schedulerId : data.ownerId) : "";
  const ownerFirst = data?.ownerName.trim().split(/\s+/)[0] ?? "";

  if (!hasEmail) {
    return (
      <div>
        <p className="text-base" data-testid="schedule-no-email">
          {candidateName} has no email address, so there is no way to send an interview invite. Add one under Edit details first.
        </p>
        <div className="mt-4 flex justify-end">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }
  if (loadError) {
    return (
      <div>
        <ErrorBox>{loadError}</ErrorBox>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Close
          </button>
          <button type="button" className={primaryButton} onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!data) return <p className="text-base text-text-muted">Opening the calendar…</p>;

  const field = "mb-1 block text-sm font-semibold";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pickMode) {
          if (readyToOffer && !pending) offer();
        } else if (readyToBook && !pending) book({ mode: connected ? "google" : "ics", force: force || busyThen });
      }}
      className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto pr-1"
    >
      {offerAgain ? null : <div role="group" aria-label="How to schedule" className="flex flex-wrap gap-2" data-testid="schedule-mode">
        <button type="button" aria-pressed={!pickMode} onClick={() => setPickMode(false)} className={`${pickMode ? secondaryButton : primaryButton} min-h-11`} data-testid="mode-book">
          Book a time
        </button>
        <button type="button" aria-pressed={pickMode} onClick={() => setPickMode(true)} className={`${pickMode ? primaryButton : secondaryButton} min-h-11`} data-testid="mode-pick">
          Let {firstName} pick a time
        </button>
      </div>}

      {!data.connected ? (
        <p className="text-sm text-text-muted" data-testid="schedule-not-connected">
          {data.reconnectNeeded ? "The calendar needs reconnecting in Settings." : "Google Calendar isn't connected."} Invites go out by email with a calendar file.
        </p>
      ) : emailMode ? (
        <p className="text-sm text-text-muted">Invites will go out by email with a calendar file, not through Google.</p>
      ) : null}

      <div>
        <label htmlFor="interview-title" className={field}>
          Title
        </label>
        <input id="interview-title" className={inputClass} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} aria-invalid={fields.title ? true : undefined} aria-describedby={fields.title ? "interview-title-error" : undefined} />
        <FieldError id="interview-title-error" message={fields.title} />
      </div>

      <div>
        <label htmlFor="interview-length" className={field}>
          Length (minutes)
        </label>
        <input
          id="interview-length"
          type="number"
          inputMode="numeric"
          min={15}
          max={240}
          className={`${inputClass} min-h-11 sm:w-32`}
          value={length}
          onChange={(e) => setLength(e.target.value)}
          aria-invalid={fields.lengthMinutes || !lengthOk ? true : undefined}
          aria-describedby={fields.lengthMinutes || !lengthOk ? "interview-length-error" : undefined}
        />
        <FieldError id="interview-length-error" message={fields.lengthMinutes ?? (lengthOk ? undefined : "Enter 15 to 240 minutes.")} />
      </div>

      <div>
        <label htmlFor="interview-where" className={field}>
          Where
        </label>
        <select id="interview-where" className={`${inputClass} min-h-11`} value={activeKind} onChange={(e) => setPlaceKind(e.target.value as PlaceKind)}>
          {whereOptions.map((k) => (
            <option key={k} value={k}>
              {WHERE_LABEL[k]}
            </option>
          ))}
        </select>
        <FieldError id="interview-where-error" message={fields.placeKind} />
        {activeKind !== "meet" ? (
          <>
            <label htmlFor="interview-place" className="sr-only">
              {activeKind === "in_person" ? "Address or room" : activeKind === "phone" ? "Phone details" : "Video link"}
            </label>
            <input
              id="interview-place"
              className={`${inputClass} mt-2`}
              value={places[activeKind]}
              maxLength={500}
              inputMode={activeKind === "video" ? "url" : undefined}
              placeholder={activeKind === "in_person" ? "Address or room" : activeKind === "phone" ? "Phone number or who calls whom" : "https://…"}
              onChange={(e) => setPlaces((p) => ({ ...p, [activeKind]: e.target.value }))}
              aria-invalid={fields.place ? true : undefined}
              aria-describedby={fields.place ? "interview-place-error" : undefined}
            />
            <FieldError id="interview-place-error" message={fields.place} />
          </>
        ) : null}
      </div>

      <fieldset>
        <legend className={field}>Interviewers</legend>
        <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="interviewers">
          {data.staff.map((s) => {
            const owner = s.id === lockedId;
            return (
              <li key={s.id}>
                <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
                  <input
                    type="checkbox"
                    checked={owner || chosen.has(s.id)}
                    disabled={owner}
                    onChange={(e) =>
                      setChosen((current) => {
                        const next = new Set(current);
                        if (e.target.checked) next.add(s.id);
                        else next.delete(s.id);
                        return next;
                      })
                    }
                  />
                  {s.name}
                </label>
              </li>
            );
          })}
        </ul>
        <FieldError id="interview-interviewers-error" message={fields.interviewerIds} />
        {connected ? (
          <p className="mt-1 text-xs text-text-muted" data-testid="calendar-checked-note">
            Only {ownerFirst}&apos;s calendar is checked.
          </p>
        ) : null}
      </fieldset>

      {pickMode ? (
        <OfferTimesFields
          connected={connected}
          reconnectNeeded={data.reconnectNeeded}
          days={days}
          busyFailed={Boolean(connected && busy === null)}
          offerMode={offerMode}
          onOfferMode={setOfferMode}
          windowDays={windowDays}
          onWindowDays={setWindowDays}
          slots={offerSlots}
          onSlots={setOfferSlots}
          firstName={firstName}
          errors={{ offerMode: fields.offerMode, windowDays: fields.windowDays, slots: fields.slots }}
        />
      ) : null}
      <fieldset hidden={pickMode}>
        <legend className={field}>Time (Central Time)</legend>
        {connected && busy === null ? (
          <p className="mb-2 text-sm text-danger-text" role="status" data-testid="free-busy-failed">
            Couldn&apos;t read your calendar. You can still pick another time.
          </p>
        ) : null}
        {connected && busy && !custom ? (
          days.length === 0 ? (
            <p className="mb-2 text-sm text-text-muted" data-testid="no-suggestions">
              No open times in the next {data.settings.lookaheadDays} days. Pick another time.
            </p>
          ) : (
            <div className="flex flex-col gap-3" data-testid="suggested-times">
              {days.map((day) => {
                const all = expanded.has(day.date);
                const shown = all ? day.starts : day.starts.slice(0, SHOWN_PER_DAY);
                return (
                  <div key={day.date} data-testid="slot-day">
                    <p className="m-0 mb-1 text-sm font-semibold">{day.label}</p>
                    <div className="flex flex-wrap gap-2">
                      {shown.map((s) => (
                        <button
                          key={s.toISOString()}
                          type="button"
                          data-testid="slot"
                          aria-pressed={slot === s.toISOString()}
                          onClick={() => {
                            setSlot(s.toISOString());
                            setForce(false);
                            setFailure(null);
                          }}
                          className="min-h-11 rounded-(--radius) border border-border bg-surface px-3 text-sm hover:border-border-strong aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-chip-bg min-[760px]:min-h-9"
                        >
                          {formatChurchClock(s)}
                        </button>
                      ))}
                      {day.starts.length > SHOWN_PER_DAY && !all ? (
                        <button type="button" className={textButton} onClick={() => setExpanded((e) => new Set(e).add(day.date))}>
                          Show more
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : null}
        {connected && !custom ? (
          <button type="button" className={`${textButton} mt-2`} data-testid="pick-another-time" onClick={() => setCustom(true)}>
            Pick another time
          </button>
        ) : null}
        {custom ? (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="interview-date" className="mb-1 block text-xs font-semibold text-text-muted">
                Date
              </label>
              <input id="interview-date" type="date" className={`${inputClass} min-h-11`} value={date} onChange={(e) => { setDate(e.target.value); setForce(false); }} />
            </div>
            <div>
              <label htmlFor="interview-time" className="mb-1 block text-xs font-semibold text-text-muted">
                Start time
              </label>
              <input id="interview-time" type="time" step={900} className={`${inputClass} min-h-11`} value={time} onChange={(e) => { setTime(e.target.value); setForce(false); }} />
            </div>
            {connected && busy ? (
              <button type="button" className={textButton} onClick={() => { setCustom(false); setForce(false); }}>
                Back to suggestions
              </button>
            ) : null}
          </div>
        ) : null}
        <FieldError id="interview-time-error" message={fields.startsAt} />
        {start && !fields.startsAt ? (
          <p className="mt-2 text-sm text-text-muted" data-testid="chosen-time">
            {new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(start)} Central Time
          </p>
        ) : null}
        {busyThen ? (
          <p className="mt-1 text-sm font-semibold text-warning-text" role="status" data-testid="busy-warning">
            You&apos;re busy then.
          </p>
        ) : null}
      </fieldset>

      <div>
        <label htmlFor="interview-note" className={field}>
          Note to {candidateName.split(/\s+/)[0]} (optional)
        </label>
        <textarea id="interview-note" rows={3} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} aria-invalid={fields.note ? true : undefined} aria-describedby={fields.note ? "interview-note-error" : undefined} />
        <FieldError id="interview-note-error" message={fields.note} />
      </div>

      {failure ? (
        <div role="alert" data-testid="schedule-failure">
          <ErrorBox>{failure.kind === "busy" ? "You're busy then. Book anyway, or pick one of the fresh suggestions." : failure.message}</ErrorBox>
          {failure.kind === "unavailable" || failure.kind === "reconnect" ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {failure.kind === "unavailable" ? (
                <button type="button" className={secondaryButton} data-testid="try-again" disabled={pending} onClick={() => book({ mode: "google", force: force || busyThen })}>
                  Try again
                </button>
              ) : null}
              <button type="button" className={secondaryButton} data-testid="send-ics-instead" onClick={useEmailInvites}>
                Send email invites instead
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={(pickMode ? !readyToOffer : !readyToBook) || pending} data-testid={pickMode ? "offer-times" : "book-interview"}>
          {pickMode ? (pending ? "Sending…" : `Send times to ${firstName}`) : pending ? "Booking…" : failure?.kind === "busy" ? "Book anyway" : connected ? "Book interview" : "Send email invites"}
        </button>
      </div>
    </form>
  );
}
