// Which tables hold a candidate's data, and so go into an export.

import { type PgTable } from "drizzle-orm/pg-core";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/data/comms/schema";
import { document, documentText, person } from "@/data/core/schema";
import {
  applicantLink,
  application,
  applicationDocument,
  interview,
  interviewInterviewer,
  interviewScorecard,
  interviewSlot,
  applicationFormAnswer,
  applicationHistory,
  applicationVote,
  assessmentResult,
  candidateStep,
  committeeFeedback,
  candidateWriteup,
  keepInMind,
  legalHold,
  note,
  noteMention,
  newHireDetails,
  onboarding,
  onboardingAnswer,
  onboardingExtra,
  onboardingTask,
  safeguardCheck,
  shareLinkApplication,
  stepSubmission,
  todayLater,
} from "@/data/hiring/schema";

/**
 * Every table read for a candidate. The guard test checks that each table
 * whose foreign keys reach `application` or `person` is listed here.
 */
export const CANDIDATE_EXPORT_TABLES: readonly PgTable[] = [
  person,
  document,
  documentText,
  application,
  applicationHistory,
  note,
  noteMention,
  applicationDocument,
  applicantLink,
  candidateWriteup,
  applicationFormAnswer,
  candidateStep,
  stepSubmission,
  assessmentResult,
  shareLinkApplication,
  legalHold,
  keepInMind,
  safeguardCheck,
  onboarding,
  onboardingTask,
  newHireDetails,
  onboardingAnswer,
  onboardingExtra,
  committeeFeedback,
  applicationVote,
  message,
  messageAttachment,
  messageReply,
  replyAddress,
  loggedContact,
  // Epic 14 (E14-REQ-19, INV-7): the application's interviews and who interviews.
  interview,
  interviewInterviewer,
  interviewSlot,
  interviewScorecard,
  // Story 18.1: who put this candidate off on their Today screen, and until when.
  todayLater,
];
