// The one place to import what the applicant's own link and page can do; each job is in its own file beside this one.

/**
 * The applicant gate (AD-E4-1, AD-E4-2, story 4.2): the personal link, the
 * applicant's own page and "Email me my link again". `withAccess` refuses the
 * applicant actor; this module is the only way it acts. Every applicant read
 * takes the application id from the link, never from the request (INV-8).
 * Every link issue, refusal and page view is recorded (INV-9) with ids, enum
 * values and counts only: never a token, email or name (AD-15, E04-REQ-40).
 * The raw token is never stored, logged, audited or kept in a message.
 */

export type { ApplicantStep } from "@/data/hiring/step-views";
export type { ApplicantView, LinkRefusal } from "@/data/hiring/applicant-links";
export type { WelcomeView } from "@/data/hiring/hire-page";

export { APPLICANT_COOKIE, APPLICANT_COOKIE_MAX_AGE, applicantLinkUrl, applicantCookie, clearedApplicantCookie } from "./applicant-cookie";
export { LINK_EMAIL_SUBJECT, LINK_PERSONAL_NOTE, type LinkIssueReason, type LinkEmail, linkEmailBody, emailLinkTx, canEmailLinks, sendAfterResponse } from "./applicant-link-email";
export { LINK_AGAIN_CONFIRMATION, LINK_AGAIN_INVALID_EMAIL, linkAgainRefusals, type LinkAgainAnswer, requestLinkAgain } from "./applicant-link-again";
export { recordCappedRefusal, type ApplicantAccess, type ApplicantRequest, withApplicantAccess, openApplicantLink } from "./applicant-gate";
export { type ApplicantInterview, applicantInterviewsTx, type InterviewIcs, getInterviewIcs, type FirstDayIcs, getFirstDayIcs } from "./applicant-calendar";
export { type ApplicantPageView, type ApplicantPage, getApplicantPage } from "./applicant-page";
