// What staff are told when an interview can't be booked, changed or cancelled.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The same words as `APPLICATION_NOT_FOUND` in candidates.ts (not imported: candidates.ts imports this file). */
export const APPLICATION_NOT_FOUND = "This candidate isn't available.";

export const INTERVIEW_CLOSED = "This application has an outcome, so an interview can't be scheduled.";
export const INTERVIEW_NO_EMAIL = "This candidate has no email address, so an interview can't be scheduled.";
export const INTERVIEW_BUSY = "You're busy then.";
export const GOOGLE_DIDNT_RESPOND = "Google Calendar didn't respond.";
export const GOOGLE_NEEDS_RECONNECT = "The calendar needs reconnecting. You can send email invites instead.";

export const INTERVIEW_GONE = "This interview can't be changed any more.";
export const INTERVIEW_CHANGE_CLOSED = "This application has an outcome, so the interview can't be changed. You can still cancel it.";
export const INTERVIEW_NEEDS_RECONNECT = "Reconnect Google Calendar to change this interview.";
export const INTERVIEW_CANCEL_NEEDS_RECONNECT = "Reconnect Google Calendar to cancel this interview.";
export const INTERVIEW_NOT_CONNECTED = "Google Calendar isn't connected, so this interview can't be changed here.";
export const INTERVIEW_EVENT_GONE = "This event was deleted in Google Calendar. The next check will mark the interview Cancelled.";
