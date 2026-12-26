/** What Today hands to the page. */

import { type InterviewThisWeek } from "@/data/hiring/interviews-this-week";
import { type TodayRow } from "@/data/hiring/today";

export type TodayDocument = { id: string; fileName: string; mediaType: string; sizeBytes: number };

export type TodayInterview = InterviewThisWeek & {
  /** Everyone on it, "you" first. */
  withNames: string[];
  documents: TodayDocument[];
};

export type TodayRole = {
  roleId: string;
  title: string;
  onHold: boolean;
  active: number;
  newThisWeek: number;
  stages: { id: string; name: string; count: number }[];
};

export type TodayData = {
  today: TodayInterview[];
  later: TodayInterview[];
  waiting: TodayRow[];
  /** New applicants (first stage, no rating or note), one line per role. */
  /** `href` opens Review on the role's first new applicant. */
  newByRole: { roleId: string; title: string; count: number; href: string }[];
  /** Not contacted for 14 days or more, and nothing else waiting on them. */
  quiet: { applicationId: string; name: string; roleTitle: string; hasEmail: boolean }[];
  extras: { key: string; sentence: string; detail: string; href: string; label: string }[];
  roles: TodayRole[];
  canMessage: boolean;
};
