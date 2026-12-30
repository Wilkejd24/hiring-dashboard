// What Staff gets from every page.

import { TIME_OFF_PAGES } from "./staff-access-time-off";

/**
 * `refused`: renders <Refused/>. `redirect`: an old address that only sends on to a
 * refused page. `home`: the portal home, which for Staff is the greeting with nothing of hiring. `own`: open to
 * Staff, but holds only what was given to them: with nothing given, nothing of hiring and nothing recorded
 * (what it shows with a task is staff-tasks.test.ts). `closed`: a page that does not exist while its module is
 * closed, as the receipt module starts (receipts.test.ts opens it). `public`: has no staff session at all.
 */
export type PageDecision = "refused" | "home" | "own" | "closed" | "public" | { redirect: string };
export const PAGES: Record<string, PageDecision> = {
  ...TIME_OFF_PAGES,
  "app/(staff)/(home)/page.tsx": "home",
  "app/(staff)/today/page.tsx": "refused",
  "app/(staff)/access-log/page.tsx": { redirect: "/settings/access-log" },
  "app/(staff)/alerts/page.tsx": "refused",
  "app/(staff)/keep-in-mind/page.tsx": "refused",
  // Story 20.3: the reader's own onboarding tasks. No permission; bound to "assigned to me".
  "app/(staff)/my-tasks/page.tsx": "own",
  // Story 19.10: how far the reader is with the walkthrough, and nothing else.
  "app/(staff)/getting-started/page.tsx": "own",
  "app/(staff)/getting-started/phone/page.tsx": "own",
  "app/(staff)/my-calendar/page.tsx": "refused",
  // Story 20.2: the Onboarding module. `candidate.view`, so nothing of it for Staff (their own tasks are story 20.3).
  "app/(staff)/onboarding/(list)/page.tsx": "refused",
  "app/(staff)/onboarding/[applicationId]/page.tsx": "refused",
  // Story 26.4: to Staff who run no offboarding, its address is one that was never used.
  "app/(staff)/onboarding/leaving/[id]/page.tsx": "closed",
  "app/(staff)/records/page.tsx": { redirect: "/settings/records" },
  // Story 22.1: communications. Refused while the module is closed, as it starts; communications.test.ts opens it.
  "app/(staff)/communications/page.tsx": "refused",
  "app/(staff)/communications/calendar/page.tsx": "refused",
  "app/(staff)/communications/[id]/page.tsx": "refused",
  "app/(staff)/communications/[id]/edit/page.tsx": "refused",
  // Story 22.2: design work and To do, for those who change the plan.
  "app/(staff)/communications/requests/[id]/brief/page.tsx": "refused",
  "app/(staff)/communications/to-do/page.tsx": { redirect: "/communications/requests" },
  "app/(staff)/communications/requests/page.tsx": "refused",
  "app/(staff)/communications/requests/new/page.tsx": "refused",
  "app/(staff)/communications/requests/[id]/edit/page.tsx": "refused",
  "app/(staff)/communications/requests/[id]/page.tsx": "refused",
  "app/(staff)/receipts/(mine)/page.tsx": "closed",
  "app/(staff)/receipts/(mine)/check/[id]/page.tsx": "closed",
  "app/(staff)/receipts/mileage/page.tsx": "closed",
  "app/(staff)/receipts/mileage/new/page.tsx": "closed",
  "app/(staff)/receipts/mileage/[id]/page.tsx": "closed",
  "app/(staff)/receipts/mileage/places/page.tsx": "closed",
  "app/(staff)/receipts/practice/[step]/page.tsx": "closed",
  "app/(staff)/receipts/spending/page.tsx": "closed",
  // Story 21.4: handing in, and finance's pages, which do not exist without finance access either.
  "app/(staff)/receipts/hand-in/page.tsx": "closed",
  // Story 21.11: where one's own reports are emailed.
  "app/(staff)/receipts/send-to/page.tsx": "closed",
  "app/(staff)/receipts/finance/page.tsx": "closed",
  "app/(staff)/receipts/finance/[id]/page.tsx": "closed",
  "app/(staff)/receipts/finance/left/[id]/page.tsx": "closed",
  "app/(staff)/reports/page.tsx": "refused",
  "app/(staff)/roles/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/boards/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/committee/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/compare/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/decisions/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/import/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/review/page.tsx": "refused",
  "app/(staff)/roles/[roleId]/setup/page.tsx": "refused",
  "app/(staff)/search/page.tsx": "refused",
  "app/(staff)/settings/(index)/page.tsx": "refused",
  "app/(staff)/settings/access-log/page.tsx": "refused",
  "app/(staff)/settings/calendar/page.tsx": "refused",
  "app/(staff)/settings/communications/page.tsx": "refused",
  "app/(staff)/settings/communications/deadlines/page.tsx": "refused",
  "app/(staff)/settings/communications/design-site/page.tsx": "refused",
  "app/(staff)/settings/communications/places/page.tsx": "refused",
  "app/(staff)/settings/communications/planning-center/page.tsx": "refused",
  "app/(staff)/settings/home/page.tsx": "refused",
  "app/(staff)/settings/interviews/page.tsx": "refused",
  "app/(staff)/settings/onboarding/(list)/page.tsx": "refused",
  "app/(staff)/settings/onboarding/[id]/page.tsx": "refused",
  "app/(staff)/settings/onboarding/good-to-know/page.tsx": "refused",
  "app/(staff)/settings/onboarding/offboarding/page.tsx": "refused",
  "app/(staff)/settings/receipts/page.tsx": "refused",
  "app/(staff)/settings/receipts/accounts/page.tsx": "refused",
  "app/(staff)/settings/receipts/church/page.tsx": "refused",
  "app/(staff)/settings/receipts/mileage/page.tsx": "refused",
  "app/(staff)/settings/receipts/move/page.tsx": "refused",
  "app/(staff)/settings/receipts/reports/page.tsx": "refused",
  "app/(staff)/settings/records/page.tsx": "refused",
  "app/(staff)/settings/templates/page.tsx": "refused",
  "app/(staff)/settings/users/(list)/page.tsx": "refused",
  "app/(staff)/settings/users/add/page.tsx": "refused",
  "app/(staff)/settings/users/[id]/page.tsx": "refused",
  "app/(staff)/settings/website/page.tsx": "refused",
  "app/(staff)/templates/page.tsx": { redirect: "/settings/templates" },
  "app/(staff)/users/page.tsx": { redirect: "/settings/users" },
  "app/(staff)/users/[id]/page.tsx": { redirect: "/settings/users/" },
  "app/(preview)/roles/[roleId]/preview/page.tsx": "refused",
  // Story 20.1, "See their page": `onboarding.manage` only.
  "app/(preview)/applications/[applicationId]/their-page/page.tsx": "refused",
  "app/(apply)/jobs/page.tsx": "public",
  "app/(apply)/jobs/[roleId]/page.tsx": "public",
  "app/(apply)/jobs/[roleId]/apply/page.tsx": "public",
  "app/(apply)/my/page.tsx": "public",
  "app/(apply)/my/expired/page.tsx": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/page.tsx": "public",
  "app/(embed)/embed/jobs/page.tsx": "public",
  "app/(review)/review/[linkId]/page.tsx": "public",
  "app/(review)/review/[linkId]/[applicationId]/page.tsx": "public",
  "app/r/page.tsx": "public",
  "app/sign-in/page.tsx": "public",
};
