/**
 * E13-REQ-30 (D13-6): the boards the kit knows, in code. Each `key` is a source
 * key (data/hiring/sources.ts) so counts match. Prices are "as of Dec 2026"; the
 * source and date for each are in the epic's research file. Adding a board is
 * one entry here and one in `sources.ts`.
 */
export type JobBoard = {
  key: string;
  name: string;
  /** Where the board's post page is, or null for the automatic boards. */
  postUrl: string | null;
  cost: string;
  /** Default days a post stays up; null when automatic or the board does not say. */
  postDays: number | null;
  /** True when the app already puts the job there (no actions, no marks). */
  automatic: boolean;
  /** Listed under "Paid boards". */
  paid: boolean;
  /** One short line. */
  tip: string;
};

const CHURCH_TIP = "Paste the apply link where it asks how to apply.";

function manual(key: string, name: string, postUrl: string, cost: string, postDays: number | null, tip: string, paid = false): JobBoard {
  return { key, name, postUrl, cost, postDays, automatic: false, paid, tip };
}
function automatic(key: string, name: string): JobBoard {
  return { key, name, postUrl: null, cost: "Free", postDays: null, automatic: true, paid: false, tip: "" };
}

export const JOB_BOARDS: readonly JobBoard[] = [
  automatic("google", "Google for Jobs"),
  automatic("website", "Church website"),
  manual("indeed", "Indeed", "https://indeed.com/hire/post-job", "Free, 3 posts a month", 30, "Choose 'Apply on company site'."),
  manual("linkedin", "LinkedIn", "https://www.linkedin.com/talent/job-posting/post", "Free, 1 job at a time", 14, "Needs the church's LinkedIn Page. Free posts stop at about 10–30 applications."),
  manual("illinoisjoblink", "Illinois JobLink", "https://illinoisjoblink.illinois.gov/employer", "Free", null, "State job board. Needs the church's tax ID; approval takes 1–3 business days."),
  manual("churchjobscafe", "Church Jobs Cafe", "https://www.churchjobscafe.com/dashboard/post-a-job/", "Free basic post", 30, "Pick the free Basic package."),
  manual("churchposting", "ChurchPosting", "https://churchposting.com/jobs/post/", "Free", null, "Church job board. Needs a free account."),
  manual("churchstaffing", "ChurchStaffing", "https://www.churchstaffing.com/employers/job-posting-process", "$269 a month", 30, CHURCH_TIP, true),
  manual("ministryjobs", "MinistryJobs", "https://ministryjobs.com/post-a-job/", "$199 for 30 days", 30, CHURCH_TIP, true),
  manual("churchjobsnet", "ChurchJobs.net", "https://www.churchjobs.net/employers/post-church-job-opening/", "From $199", 30, CHURCH_TIP, true),
  manual("churchjobfinder", "ChurchJobFinder / ChurchLeaders", "https://churchjobfinder.com/employers/jobs/create", "$219 for 60 days", 60, CHURCH_TIP, true),
];

export const MANUAL_BOARDS = JOB_BOARDS.filter((b) => !b.automatic);

export function boardByKey(key: string): JobBoard | undefined {
  return JOB_BOARDS.find((b) => b.key === key);
}
