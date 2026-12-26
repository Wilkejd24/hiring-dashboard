"use client";

// The form inside the Schedule interview dialog: its sections in order, and the submit button.

import { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN } from "@/data/hiring/offer-model";
import { primaryButton, textButton } from "@/components/controls/styles";
import { InterviewBasicsFields } from "./interview-basics-fields";
import { InterviewNoteFields } from "./interview-note-fields";
import type { PlaceKind } from "./interview-place";
import { interviewSubmit } from "./interview-submit";
import { InterviewTimeFields } from "./interview-time-fields";
import { InterviewWhereField } from "./interview-where-field";
import { InterviewerFields } from "./interviewer-fields";
import { OfferDeliveryChoice, useOfferDelivery } from "./offer-delivery";
import { OfferLinkPanel } from "./offer-link-panel";
import { OfferTimesFields } from "./offer-times-fields";
import { NoEmailNotice, ScheduleLoadFailed } from "./schedule-cannot-open";
import { ScheduleFailure } from "./schedule-failure";
import type { EditInterview } from "./schedule-interview-dialog";
import { ScheduleModeToggle } from "./schedule-mode-toggle";
import { useInterviewAvailability } from "./use-interview-availability";
import { useLoadScheduleData } from "./use-load-schedule-data";
import { useScheduleFields } from "./use-schedule-fields";
import { firstNameOf } from "@/data/core/first-name";

export function ScheduleForm({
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
  const form = useScheduleFields({ stageName, offerAgain, edit });
  const {
    data, loadError, title, templateId, placeKind, places, sent, pending, setReload, emailMode, pickMode, setPickMode, offerMode, setOfferMode,
    windowDays, setWindowDays, offerSlots, setOfferSlots, failure, fields, force, notify, setNotify,
  } = form;
  const delivery = useOfferDelivery(data);
  const { deliveredBy } = delivery;
  useLoadScheduleData({ applicationId, offerAgain, edit, form });
  const availability = useInterviewAvailability({ edit, form });
  const { connected, lengthMinutes, lengthOk, unreadable, busy, days, start, warned } = availability;

  const whereOptions: PlaceKind[] = connected ? ["meet", "in_person", "phone"] : ["in_person", "phone", "video"];
  if (edit && !whereOptions.includes(edit.placeKind)) whereOptions.push(edit.placeKind);
  // Story 16.6: a template's own video link is used even with the calendar connected.
  if (connected && templateId && placeKind === "video" && places.video.trim()) whereOptions.push("video");
  const activeKind = whereOptions.includes(placeKind) ? placeKind : whereOptions[0];
  const placeOk = activeKind === "meet" || places[activeKind].trim() !== "";
  const readyToBook = (edit ? true : hasEmail) && data !== null && start !== null && lengthOk && title.trim() !== "" && placeOk;
  const firstName = firstNameOf(candidateName);
  const readyToOffer =
    hasEmail && data !== null && lengthOk && title.trim() !== "" && placeOk && (offerMode === "open" ? data.connected && unreadable.length === 0 : offerSlots.length >= OFFER_SLOTS_MIN && offerSlots.length <= OFFER_SLOTS_MAX);

  const { offer, book, useEmailInvites } = interviewSubmit({ applicationId, onClose, offerAgain, edit, form, start, lengthMinutes, activeKind, deliveredBy });

  if (sent) return <OfferLinkPanel sent={sent} firstName={firstName} onClose={onClose} />;

  if (!edit && !hasEmail) return <NoEmailNotice candidateName={candidateName} onClose={onClose} />;
  if (loadError) return <ScheduleLoadFailed loadError={loadError} onClose={onClose} onRetry={() => setReload((n) => n + 1)} />;
  if (!data) return <p className="text-base text-text-muted">Opening the calendar…</p>;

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
      <ScheduleModeToggle offerAgain={offerAgain} edit={edit} pickMode={pickMode} setPickMode={setPickMode} firstName={firstName} data={data} emailMode={emailMode} />

      <InterviewBasicsFields edit={edit} data={data} form={form} availability={availability} />

      <InterviewWhereField edit={edit} form={form} activeKind={activeKind} whereOptions={whereOptions} />

      <InterviewerFields edit={edit} data={data} form={form} availability={availability} />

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
      {pickMode ? <OfferDeliveryChoice {...delivery} /> : null}
      <InterviewTimeFields edit={edit} data={data} form={form} availability={availability} />

      <InterviewNoteFields candidateName={candidateName} form={form} />

      {edit ? (
        <div>
          <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} data-testid="let-everyone-know" />
            Let everyone know
          </label>
          <p className="m-0 text-xs text-text-muted">Tick it to share a new title or note. A new time, place or interviewer always tells everyone.</p>
        </div>
      ) : null}

      {failure ? <ScheduleFailure failure={failure} edit={edit} pending={pending} force={force} warned={warned} book={book} useEmailInvites={useEmailInvites} /> : null}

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
