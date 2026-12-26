// The one place to import the interview operations from; each job is in its own file beside this one.

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): scheduling an interview through the data
 * access layer. Booking needs `message.send`; the Interviews card needs
 * `candidate.view`. Audit (INV-9): `interview.scheduled` (interview id,
 * application id, `via`, place kind, interviewer count), `interview.invites_sent`
 * (sent and failed counts) and `interview.viewed`. Details hold ids, enums and
 * counts: never an address, a name, a note, an email body or a token.
 */

export {
  INTERVIEW_CLOSED,
  INTERVIEW_NO_EMAIL,
  INTERVIEW_BUSY,
  GOOGLE_DIDNT_RESPOND,
  GOOGLE_NEEDS_RECONNECT,
  INTERVIEW_GONE,
  INTERVIEW_CHANGE_CLOSED,
  INTERVIEW_NEEDS_RECONNECT,
  INTERVIEW_CANCEL_NEEDS_RECONNECT,
  INTERVIEW_NOT_CONNECTED,
  INTERVIEW_EVENT_GONE,
} from "./interview-refusals";
export { type CalendarState, calendarStateTx } from "./interview-calendar-state";
export { type ScheduleData, loadScheduleData } from "./interview-schedule-data";
export { type Booked, bookInterview } from "./interview-book";
export { icalUidFor, firstWord } from "./interview-invites";
export { type InterviewsView, listInterviews } from "./interview-card";
export { deleteGoogleEventsAfterCommit } from "./interview-google-events";
export { type Changed, changeInterview } from "./interview-change";
export { type Cancelled, cancelInterview } from "./interview-cancel";
export { type SyncCounts, runInterviewSync } from "./interview-google-sync";
