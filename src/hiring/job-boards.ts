/**
 * E13-REQ-30 (D13-6): the job boards the kit knows, in code. Each `key` is a
 * source key (src/hiring/sources.ts, story 1) so counts match. Prices are "as
 * of Dec 2026". Adding a board is one entry here and one in `sources.ts`.
 */
export type JobBoard = {
  key: string;
  name: string;
  /** Where the board's post page is, or null when it has none (automatic boards) or none is confirmed yet. */
  postUrl: string | null;
  cost: string;
  /** Default days a post stays up; null for automatic boards. */
  postDays: number | null;
  /** True when the app already puts the job there (no copy fields, no marks). */
  automatic: boolean;
  tips: string[];
};

const CHURCH_TIP = "Paste the apply link where the board asks how to apply.";

export const JOB_BOARDS: readonly JobBoard[] = [
  { key: "google", name: "Google for Jobs", postUrl: null, cost: "Free", postDays: null, automatic: true, tips: [] },
  { key: "website", name: "Church website", postUrl: null, cost: "Free", postDays: null, automatic: true, tips: [] },
  {
    key: "indeed",
    name: "Indeed",
    postUrl: "https://indeed.com/hire/post-job",
    cost: "Free, up to 3 posts a month (as of Dec 2026)",
    postDays: 30,
    automatic: false,
    tips: ["Choose 'Apply on company site' and paste the apply link."],
  },
  {
    key: "linkedin",
    name: "LinkedIn",
    postUrl: "https://business.linkedin.com/talent-solutions/post-jobs/welcome",
    cost: "Free, 1 post at a time (as of Dec 2026)",
    postDays: 14,
    automatic: false,
    tips: ["Paste the apply link as the external apply URL. Free posts can't repeat the same title within 7 days."],
  },
  {
    key: "churchstaffing",
    name: "ChurchStaffing",
    postUrl: "https://help.churchstaffing.com/support/solutions/articles/19792-how-do-i-post-a-job-",
    cost: "$269 a month (as of Dec 2026)",
    postDays: 30,
    automatic: false,
    tips: [CHURCH_TIP],
  },
  {
    key: "ministryjobs",
    name: "MinistryJobs",
    postUrl: "https://ministryjobs.com/post-a-job/",
    cost: "$199 for 30 days (as of Dec 2026)",
    postDays: 30,
    automatic: false,
    tips: [CHURCH_TIP],
  },
  {
    key: "churchjobsnet",
    name: "ChurchJobs.net",
    postUrl: "https://www.churchjobs.net/employers/post-church-job-opening/",
    cost: "From $199 (as of Dec 2026)",
    postDays: 30,
    automatic: false,
    tips: [CHURCH_TIP],
  },
  {
    key: "churchjobfinder",
    name: "ChurchJobFinder / ChurchLeaders",
    postUrl: "https://churchjobfinder.com",
    cost: "About $219 (as of Dec 2026)",
    postDays: 30,
    automatic: false,
    tips: [CHURCH_TIP],
  },
  // The post-page address is not confirmed; the row shows no "Open post page" link until a person confirms it.
  { key: "churchjobscafe", name: "Church Jobs Cafe", postUrl: null, cost: "Basic post free (as of Dec 2026)", postDays: 30, automatic: false, tips: [CHURCH_TIP] },
];

export const MANUAL_BOARDS = JOB_BOARDS.filter((b) => !b.automatic);
export const VANDERBLOEMEN = { text: "Vanderbloemen: a search firm; contact them for a paid search.", url: "https://vanderbloemen.com/jobs" } as const;

export function boardByKey(key: string): JobBoard | undefined {
  return JOB_BOARDS.find((b) => b.key === key);
}
export function manualBoardKeys(): string[] {
  return MANUAL_BOARDS.map((b) => b.key);
}
