"use client";

import { PhoneInput } from "@/app/ui/contact-inputs";
import { formatPhone } from "@/src/core/phone-format";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { ScheduleData } from "@/src/access/interviews";
import {
  INTERVIEW_LENGTHS,
  INTERVIEW_LENGTH_DEFAULT,
  INTERVIEW_TYPES,
  type InterviewTypeId,
} from "@/src/hiring/interview-types";
import { CHURCH } from "@/src/core/church";
import { formatChurchClock, overlapsBusy, suggestSlots, wallToUtc } from "@/src/hiring/slots";
import { bookInterviewAction, changeInterviewAction, loadScheduleDataAction } from "./interview-actions";
import { OfferTimesFields } from "./offer-times-fields";
import { offerInterviewAction } from "./offer-actions";
import { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN, OFFER_WINDOW_DEFAULT } from "@/src/hiring/offer-model";
import {
  announceSaved,
  Dialog,
  ErrorBox,
  FieldError,
  inputClass,
  primaryButton,
  secondaryButton,
  textButton,
  useUnsavedGuard,
  useChanged,
} from "../../../ui";

type PlaceKind = "meet" | "in_person" | "phone" | "video";
const WHERE_LABEL: Record<PlaceKind, string> = { meet: "Google Meet", in_person: "In person", phone: "Phone", video: "Video link" };
const SHOWN_PER_DAY = 3;

const churchAddress = () => {
  const a = CHURCH.address;
  return `${a.street}, ${a.locality}, ${a.region} ${a.postalCode}`;
};

/** Story 14.3 (E14-REQ-20): Change opens this dialog with an interview's current values. */
export type EditInterview = {
  id: string;
  title: string;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  note: string | null;
  interviewerNote: string | null;
  interviewerIds: string[];
  /** The calendar owner (Google) or the scheduler (`.ics`): always an interviewer. */
  lockedInterviewerId: string;
  via: "google" | "ics";
};

const toBlock = (b: { start: string; end: string }) => ({ start: new Date(b.start), end: new Date(b.end) });

/** "Pat Smith's calendar" (the same words the server uses). */
function calendarsOf(names: string[]): string {
  return `${names.map((n) => `${n}'s`).join(" and ")} calendar${names.length > 1 ? "s" : ""}`;
}

/** The church-time date and time boxes' values for a moment. */
function churchDateTime(at: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** An interview type's place kind: Video becomes a Google Meet link while the calendar is connected, else a pasted video link. */
function kindFor(type: InterviewTypeId, connected: boolean): PlaceKind {
  return type === "video" ? (connected ? "meet" : "video") : type;
}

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
  edit,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  stageName: string;
  candidateName: string;
  hasEmail: boolean;
  /** Story 14.5: offer new times for this Offered interview (pick mode only). */
  offerAgain?: { interviewId: string };
  /** Change mode (story 14.3): the interview's current values. */
  edit?: EditInterview;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={offerAgain ? "Offer new times" : edit ? "Change interview" : "Schedule interview"}
      testId={offerAgain ? "offer-again-dialog" : edit ? "change-interview-dialog" : "schedule-interview-dialog"}
    >
      {open ? <ScheduleForm applicationId={applicationId} stageName={stageName} candidateName={candidateName} hasEmail={hasEmail} onClose={onClose} edit={edit} offerAgain={offerAgain} /> : null}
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
  edit,
}: {
  applicationId: string;
  stageName: string;
  candidateName: string;
  hasEmail: boolean;
  onClose: () => void;
  offerAgain?: { interviewId: string };
  edit?: EditInterview;
}) {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const [title, setTitle] = useState(edit?.title ?? stageName);
  const [typeId, setTypeId] = useState<string>("");
  const [length, setLength] = useState(edit ? String(edit.lengthMinutes) : String(INTERVIEW_LENGTH_DEFAULT));
  const [placeKind, setPlaceKind] = useState<PlaceKind>(edit?.placeKind ?? "in_person");
  const [places, setPlaces] = useState<Record<"in_person" | "phone" | "video", string>>({
    in_person: edit?.placeKind === "in_person" ? (edit.place ?? "") : churchAddress(),
    phone: edit?.placeKind === "phone" ? formatPhone(edit.place) : "",
    video: edit?.placeKind === "video" ? (edit.place ?? "") : "",
  });
  const [phoneBlur, setPhoneBlur] = useState<string | null>(null);
  const [note, setNote] = useState(edit?.note ?? "");
  const [interviewerNote, setInterviewerNote] = useState(edit?.interviewerNote ?? "");
  const [templateId, setTemplateId] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set(edit?.interviewerIds ?? []));
  const [slot, setSlot] = useState<string | null>(null);
  const [custom, setCustom] = useState(Boolean(edit));
  const [date, setDate] = useState(edit ? churchDateTime(edit.startsAt).date : "");
  const [time, setTime] = useState(edit ? churchDateTime(edit.startsAt).time : "");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [emailMode, setEmailMode] = useState(edit?.via === "ics");
  const [notify, setNotify] = useState(false);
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
  const [chosenDelivery, setDeliveredBy] = useState<"email" | "staff" | null>(null);
  const [sent, setSent] = useState<{ url: string; roleTitle: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // What the scheduler filled in itself is no one's work: the form is compared with how it stood once that was done.
  const values = { title, typeId, length, placeKind, places, note, interviewerNote, templateId, chosen: [...chosen].sort(), slot, custom, date, time, notify, offerMode, windowDays, offerSlots };
  const [filled, setFilled] = useState<typeof values | null>(null);
  if (initialized && filled === null) setFilled(values);
  useUnsavedGuard(useChanged(values, filled ?? values) && sent === null && !pending, edit ? "Discard your changes to this interview?" : "Discard this unsaved interview?");
  // Remembered per staff user in this browser; the dialog only renders once opened, so storage is read on the client.
  const deliveryKey = data ? `offer-delivery:${data.schedulerId}` : null;
  const remembered = useMemo<"email" | "staff">(() => {
    try {
      return deliveryKey && window.localStorage.getItem(deliveryKey) === "staff" ? "staff" : "email";
    } catch {
      return "email";
    }
  }, [deliveryKey]);
  const deliveredBy = chosenDelivery ?? remembered;
  function chooseDelivery(value: "email" | "staff") {
    setDeliveredBy(value);
    try {
      if (deliveryKey) window.localStorage.setItem(deliveryKey, value);
    } catch {
      // Not remembered; the choice still applies now.
    }
  }
  async function copyText(which: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
    } catch {
      setCopied(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    loadScheduleDataAction(applicationId, offerAgain?.interviewId ?? edit?.id)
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
          if (!edit) {
            setTypeId("video");
            if (result.data.candidatePhone) setPlaces((p) => ({ ...p, phone: formatPhone(result.data.candidatePhone) }));
            setPlaceKind(kindFor("video", result.data.connected));
            setChosen(new Set([result.data.ownerId]));
            setCustom(!result.data.connected);
            setOfferMode(result.data.connected ? "open" : "slots");
          }
        } else {
          setChosen((current) => new Set([...current, edit?.lockedInterviewerId ?? result.data.ownerId]));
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
  const lengthOk = (INTERVIEW_LENGTHS as readonly number[]).includes(lengthMinutes) || lengthMinutes === edit?.lengthMinutes;
  const lengthChoices: number[] = edit && !(INTERVIEW_LENGTHS as readonly number[]).includes(edit.lengthMinutes) ? [...INTERVIEW_LENGTHS, edit.lengthMinutes] : [...INTERVIEW_LENGTHS];
  // Story 15.1: the other interviewers ticked. A calendar that couldn't be read is named and never counted as free.
  const colleagues = useMemo(() => data?.staff.filter((s) => s.id !== data.ownerId && chosen.has(s.id)) ?? [], [data, chosen]);
  const unreadable = connected && data?.busy ? colleagues.filter((s) => !data.team[s.id]) : [];
  const ownerBusy = useMemo(() => data?.busy?.map(toBlock) ?? null, [data]);
  const busy = useMemo(() => (ownerBusy ? [...ownerBusy, ...colleagues.flatMap((s) => data?.team[s.id]?.map(toBlock) ?? [])] : null), [ownerBusy, colleagues, data]);
  const days = useMemo(
    () => (data && connected && busy && lengthOk && unreadable.length === 0 ? suggestSlots({ now, busy, settings: data.settings, lengthMinutes }) : []),
    [data, connected, busy, unreadable.length, lengthOk, lengthMinutes, now],
  );

  // The chosen start: a suggestion, or a typed date and time (15-minute steps).
  const customStart = useMemo(() => {
    if (!custom || !date || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(":").map(Number);
    return wallToUtc(date, h * 60 + m);
  }, [custom, date, time]);
  const start = custom ? customStart : slot ? new Date(slot) : null;
  const end = start && lengthOk ? new Date(start.getTime() + lengthMinutes * 60_000) : null;
  // A change would always overlap the interview's own event, so the busy warning is for new bookings only.
  // When changing, only people being added are checked: everyone else's calendar already holds this interview.
  const busyNames =
    connected && start && end
      ? colleagues.filter((s) => !(edit?.interviewerIds ?? []).includes(s.id) && overlapsBusy(start, end, data?.team[s.id]?.map(toBlock) ?? [])).map((s) => s.name)
      : [];
  const ownerBusyThen = Boolean(!edit && connected && ownerBusy && start && end && overlapsBusy(start, end, ownerBusy));
  const busyThen = ownerBusyThen || busyNames.length > 0;
  // A warning on screen (busy, or unreadable) means booking now is the scheduler's own choice.
  const warned = !edit && (busyThen || Boolean(start && unreadable.length > 0));

  const whereOptions: PlaceKind[] = connected ? ["meet", "in_person", "phone"] : ["in_person", "phone", "video"];
  if (edit && !whereOptions.includes(edit.placeKind)) whereOptions.push(edit.placeKind);
  // Story 16.6: a template's own video link is used even with the calendar connected.
  if (connected && templateId && placeKind === "video" && places.video.trim()) whereOptions.push("video");
  const activeKind = whereOptions.includes(placeKind) ? placeKind : whereOptions[0];
  const placeOk = activeKind === "meet" || places[activeKind].trim() !== "";
  const readyToBook = (edit ? true : hasEmail) && data !== null && start !== null && lengthOk && title.trim() !== "" && placeOk;
  const firstName = candidateName.trim().split(/\s+/)[0] ?? candidateName;
  const readyToOffer =
    hasEmail && data !== null && lengthOk && title.trim() !== "" && placeOk && (offerMode === "open" ? data.connected && unreadable.length === 0 : offerSlots.length >= OFFER_SLOTS_MIN && offerSlots.length <= OFFER_SLOTS_MAX);

  /** Epic 16 story 6: fills the form from a saved setup; everything stays editable. */
  function applyTemplate(id: string) {
    setTemplateId(id);
    const t = data?.templates.find((x) => x.id === id);
    if (!t) return;
    setTypeId(t.typeId);
    setLength(String(t.lengthMinutes));
    setPlaces({
      in_person: t.typeId === "in_person" && t.place ? t.place : churchAddress(),
      phone: formatPhone(t.typeId === "phone" && t.place ? t.place : data!.candidatePhone),
      video: t.typeId === "video" && t.place ? t.place : "",
    });
    setPlaceKind(t.typeId === "video" && (t.place || emailMode) ? "video" : kindFor(t.typeId, connected));
    setInterviewerNote(t.interviewerNote ?? "");
    const active = new Set(data!.staff.map((s) => s.id));
    setChosen(new Set([data!.ownerId, ...t.interviewerIds.filter((i) => active.has(i))]));
    setSlot(null);
    setForce(false);
  }

  function offer() {
    setFailure(null);
    setFields({});
    startTransition(async () => {
      let result;
      try {
        result = await offerInterviewAction(applicationId, {
          title,
          typeId: typeId || null,
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerNote,
          templateId: templateId || undefined,
          interviewerIds: [...chosen],
          offerMode,
          windowDays,
          deliveredBy,
          slots: offerMode === "slots" ? offerSlots : [],
          ...(offerAgain ? { interviewId: offerAgain.interviewId } : {}),
        });
      } catch {
        setFailure({ kind: "other", message: "Couldn't send the times. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        if (result.data.link) {
          announceSaved("Times saved");
          setSent(result.data.link);
          return;
        }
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
        const fieldsToSend = {
          title,
          typeId: typeId || null,
          startsAt: start.toISOString(),
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerNote,
          templateId: templateId || undefined,
          interviewerIds: [...chosen],
        };
        result = edit
          ? await changeInterviewAction(edit.id, { ...fieldsToSend, notify })
          : await bookInterviewAction(applicationId, { ...fieldsToSend, mode: options.mode, force: options.force });
      } catch {
        setFailure({ kind: "other", message: "Couldn't schedule the interview. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        announceSaved(edit ? "Interview changed" : "Interview booked");
        onClose();
        return;
      }
      const code = result.error.code;
      if (code === "busy") {
        setForce(true);
        setFailure({ kind: "busy", message: result.error.message });
        setReload((n) => n + 1);
      } else if (code === "google_unavailable") setFailure({ kind: "unavailable", message: "Google Calendar didn't respond." });
      else if (code === "google_disconnected" || code === "gone" || code === "closed" || code === "google_gone") setFailure({ kind: "other", message: result.error.message });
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
    if (placeKind === "meet") setPlaceKind("video");
    setCustom(true);
    if (start) {
      // Keep the chosen time: typed into the date and time boxes in church time.
      const typed = churchDateTime(start);
      setDate(typed.date);
      setTime(typed.time);
    }
  }

  const lockedId = edit ? edit.lockedInterviewerId : data ? (emailMode ? data.schedulerId : data.ownerId) : "";
  const ownerFirst = data?.ownerName.trim().split(/\s+/)[0] ?? "";

  if (sent) {
    const message = `Hi ${firstName}, please pick a time for your ${sent.roleTitle} interview here: ${sent.url}`;
    return (
      <div className="flex flex-col gap-3" data-testid="offer-link-panel">
        <p className="text-base">The times are saved. No email was sent. Send {firstName} this link yourself.</p>
        <input readOnly aria-label="Scheduling link" className={inputClass} value={sent.url} onFocus={(e) => e.currentTarget.select()} data-testid="offer-link" />
        <div className="flex items-center gap-3">
          <button type="button" className={primaryButton} onClick={() => copyText("link", sent.url)} data-testid="offer-copy-link">
            Copy link
          </button>
          {copied === "link" ? <span role="status" className="text-sm font-semibold" data-testid="offer-link-copied">Copied</span> : null}
        </div>
        <label htmlFor="offer-message" className="text-sm font-semibold">Suggested message</label>
        <textarea id="offer-message" readOnly rows={3} className={inputClass} value={message} />
        <div className="flex items-center gap-3">
          <button type="button" className={secondaryButton} onClick={() => copyText("message", message)} data-testid="offer-copy-message">
            Copy message
          </button>
          {copied === "message" ? <span role="status" className="text-sm font-semibold">Copied</span> : null}
        </div>
        <div className="flex justify-end">
          <button type="button" className={textButton} onClick={onClose} data-testid="offer-link-done">
            Done
          </button>
        </div>
      </div>
    );
  }

  if (!edit && !hasEmail) {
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
        } else if (readyToBook && !pending) book({ mode: connected ? "google" : "ics", force: force || warned });
      }}
      className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto pr-1"
    >
      {offerAgain || edit ? null : <div role="group" aria-label="How to schedule" className="flex flex-wrap gap-2" data-testid="schedule-mode">
        <button type="button" aria-pressed={!pickMode} onClick={() => setPickMode(false)} className={`${pickMode ? secondaryButton : primaryButton} min-h-11`} data-testid="mode-book">
          Book a time
        </button>
        <button type="button" aria-pressed={pickMode} onClick={() => setPickMode(true)} className={`${pickMode ? primaryButton : secondaryButton} min-h-11`} data-testid="mode-pick">
          Let {firstName} pick a time
        </button>
      </div>}

      {!data.connected && !edit ? (
        <p className="text-sm text-text-muted" data-testid="schedule-not-connected">
          {data.reconnectNeeded ? "The calendar needs reconnecting in Settings." : "Google Calendar isn't connected."} Invites go out by email with a calendar file.
        </p>
      ) : emailMode ? (
        <p className="text-sm text-text-muted">Invites will go out by email with a calendar file, not through Google.</p>
      ) : null}

      {edit || data.templates.length === 0 ? null : (
        <div>
          <label htmlFor="interview-template" className={field}>
            Start from a template
          </label>
          <select id="interview-template" className={`${inputClass} min-h-11`} value={templateId} onChange={(e) => applyTemplate(e.target.value)}>
            <option value="">None</option>
            {data.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {edit ? null : (
      <div>
        <span id="interview-type-label" className={field}>
          Interview type
        </span>
        <div role="radiogroup" aria-labelledby="interview-type-label" className="grid grid-cols-3 gap-2" data-testid="interview-type-picker">
          {INTERVIEW_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={typeId === t.id}
              className={`${typeId === t.id ? primaryButton : secondaryButton} min-h-11`}
              onClick={() => {
                setTypeId(t.id);
                setPlaceKind(emailMode && t.id === "video" ? "video" : kindFor(t.id, connected));
                setSlot(null);
                setForce(false);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <FieldError id="interview-type-error" message={fields.typeId} />
      </div>
      )}

      <div>
        <label htmlFor="interview-title" className={field}>
          Title
        </label>
        <input id="interview-title" className={inputClass} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} aria-invalid={fields.title ? true : undefined} aria-describedby={fields.title ? "interview-title-error" : undefined} />
        <FieldError id="interview-title-error" message={fields.title} />
      </div>

      <div>
        <span id="interview-length-label" className={field}>
          Length
        </span>
        <div role="radiogroup" aria-labelledby="interview-length-label" className="grid grid-cols-3 gap-2" data-testid="interview-length-picker">
          {lengthChoices.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={lengthMinutes === m}
              className={`${lengthMinutes === m ? primaryButton : secondaryButton} min-h-11`}
              onClick={() => {
                setLength(String(m));
                setSlot(null);
              }}
            >
              {m} minutes
            </button>
          ))}
        </div>
        <FieldError id="interview-length-error" message={fields.lengthMinutes ?? (lengthOk ? undefined : "Choose 30, 60 or 90 minutes.")} />
      </div>

      <div>
        {edit ? (
          <>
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
          </>
        ) : null}
        <FieldError id="interview-where-error" message={fields.placeKind} />
        {activeKind !== "meet" ? (
          <>
            <label htmlFor="interview-place" className="sr-only">
              {activeKind === "in_person" ? "Address" : activeKind === "phone" ? "Phone number we'll call" : "Video link"}
            </label>
            {activeKind === "phone" ? (
              <PhoneInput
                id="interview-place"
                className={`${inputClass} mt-2`}
                value={places.phone}
                required
                onValueChange={(next) => setPlaces((p) => ({ ...p, phone: next }))}
                onCheck={setPhoneBlur}
                aria-invalid={fields.place || phoneBlur ? true : undefined}
                aria-describedby={fields.place || phoneBlur ? "interview-place-error" : undefined}
              />
            ) : (
              <input
                id="interview-place"
                className={`${inputClass} mt-2`}
                value={places[activeKind]}
                maxLength={500}
                required
                inputMode={activeKind === "video" ? "url" : undefined}
                placeholder={activeKind === "video" ? "https://…" : undefined}
                onChange={(e) => setPlaces((p) => ({ ...p, [activeKind]: e.target.value }))}
                aria-invalid={fields.place ? true : undefined}
                aria-describedby={fields.place ? "interview-place-error" : undefined}
              />
            )}
            <FieldError id="interview-place-error" message={fields.place ?? (activeKind === "phone" ? (phoneBlur ?? undefined) : undefined)} />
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
            {colleagues.length > 0 ? `Times shown are when ${ownerFirst} and everyone ticked are free.` : `Times shown are when ${ownerFirst} is free.`}
          </p>
        ) : null}
        {unreadable.length > 0 ? (
          <div className="mt-2 text-sm text-warning-text" role="status" data-testid="calendar-unreadable">
            <p className="m-0 font-semibold">Couldn&apos;t read {calendarsOf(unreadable.map((s) => s.name))}, so no times are suggested.</p>
            <p className="m-0">
              {unreadable.some((s) => s.id === data.schedulerId) ? "Connect yours" : "Ask them to sign in and connect it"} at{" "}
              <a href="/my-calendar" target="_blank" rel="noreferrer">
                Your calendar
              </a>{" "}
              (/my-calendar).{" "}
              <button type="button" className={textButton} onClick={() => setReload((n) => n + 1)}>
                Check again
              </button>
            </p>
          </div>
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
      {pickMode ? (
        <fieldset>
          <legend className={field}>How should they get the link?</legend>
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2 text-base">
              <input type="radio" name="offer-delivery" checked={deliveredBy === "email"} onChange={() => chooseDelivery("email")} data-testid="delivery-email" />
              Send our email
            </label>
            <label className="flex items-center gap-2 text-base">
              <input type="radio" name="offer-delivery" checked={deliveredBy === "staff"} onChange={() => chooseDelivery("staff")} data-testid="delivery-staff" />
              I&apos;ll send it myself (copy link)
            </label>
          </div>
        </fieldset>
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
                          className="min-h-11 rounded-(--radius) border border-border bg-surface px-3 text-sm hover:border-border-strong aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-soft min-[760px]:min-h-9"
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
              <input id="interview-time" type="time" step={edit ? 60 : 900} className={`${inputClass} min-h-11`} value={time} onChange={(e) => { setTime(e.target.value); setForce(false); }} />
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
            {ownerBusyThen ? "You're busy then." : `${busyNames.join(" and ")} is busy then.`}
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

      <div>
        <label htmlFor="interview-interviewer-note" className={field}>
          Notes for interviewers (optional)
        </label>
        <textarea id="interview-interviewer-note" rows={2} className={inputClass} value={interviewerNote} maxLength={1000} onChange={(e) => setInterviewerNote(e.target.value)} aria-invalid={fields.interviewerNote ? true : undefined} aria-describedby={fields.interviewerNote ? "interview-interviewer-note-hint interview-interviewer-note-error" : "interview-interviewer-note-hint"} />
        <p id="interview-interviewer-note-hint" className="mt-1 text-xs text-text-muted">
          Only staff see this.
        </p>
        <FieldError id="interview-interviewer-note-error" message={fields.interviewerNote} />
      </div>

      {edit ? (
        <div>
          <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} data-testid="let-everyone-know" />
            Let everyone know
          </label>
          <p className="m-0 text-xs text-text-muted">Tick it to share a new title or note. A new time, place or interviewer always tells everyone.</p>
        </div>
      ) : null}

      {failure ? (
        <div role="alert" data-testid="schedule-failure">
          <ErrorBox>{failure.kind === "busy" ? "You're busy then. Book anyway, or pick one of the fresh suggestions." : failure.message}</ErrorBox>
          {failure.kind === "unavailable" || failure.kind === "reconnect" ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {failure.kind === "unavailable" ? (
                <button type="button" className={secondaryButton} data-testid="try-again" disabled={pending} onClick={() => book({ mode: "google", force: force || warned })}>
                  Try again
                </button>
              ) : null}
              {edit ? null : (
                <button type="button" className={secondaryButton} data-testid="send-ics-instead" onClick={useEmailInvites}>
                  Send email invites instead
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={(pickMode ? !readyToOffer : !readyToBook) || pending} data-testid={pickMode ? "offer-times" : "book-interview"}>
          {pickMode ? (pending ? (deliveredBy === "staff" ? "Saving…" : "Sending…") : deliveredBy === "staff" ? "Save times and get link" : `Send times to ${firstName}`) : edit ? (pending ? "Saving…" : "Save changes") : pending ? "Booking…" : failure?.kind === "busy" || (warned && connected) ? "Book anyway" : connected ? "Book interview" : "Send email invites"}
        </button>
      </div>
    </form>
  );
}
