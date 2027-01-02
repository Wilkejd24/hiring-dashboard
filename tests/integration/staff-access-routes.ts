// What Staff gets from every route.

/**
 * `status`: the one answer Staff gets, for a real id and a made-up one.
 * `open`: sign-in, sign-out and keep-alive. `public` and `worker`: never read a staff session.
 */
export type RouteDecision =
  | { method: "GET" | "POST"; status: number; location?: string; body?: unknown; numbers?: true }
  | "open"
  | "public"
  | "worker";
export const ROUTES: Record<string, RouteDecision> = {
  "app/(preview)/roles/[roleId]/preview/share-image/route.tsx": { method: "GET", status: 403 },
  "app/(staff)/interviews/confirm/[token]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/interviews/decline/[token]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/my-calendar/connect/route.ts": { method: "POST", status: 403 },
  "app/(staff)/communications/requests/[id]/files/route.ts": { method: "GET", status: 404 },
  "app/(staff)/communications/requests/files/[id]/route.ts": { method: "GET", status: 404 },
  "app/(staff)/communications/requests/upload/route.ts": { method: "POST", status: 404 },
  "app/(staff)/records/export/candidates/[personId]/route.ts": { method: "GET", status: 403 },
  "app/(staff)/records/export/system/route.ts": { method: "GET", status: 403 },
  // Story 21.2: the receipt module is closed here, so there is nothing (receipts-add.test.ts opens it).
  "app/(staff)/receipts/files/[fileId]/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/read/route.ts": { method: "POST", status: 404 },
  "app/(staff)/receipts/upload/route.ts": { method: "POST", status: 404 },
  // Story 21.4: the PDF and spreadsheet, and handed-in files for finance (receipts-hand-in-views.test.ts opens them).
  "app/(staff)/receipts/export/route.ts": { method: "GET", status: 404 },
  // Story 21.11: the mileage report (receipts-report-mileage.test.ts opens it).
  "app/(staff)/receipts/mileage/report/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/finance/export/route.ts": { method: "GET", status: 404 },
  "app/(staff)/receipts/finance/files/[fileId]/route.ts": { method: "GET", status: 404 },
  "app/(staff)/roles/[roleId]/boards/write/route.ts": { method: "POST", status: 200, body: { mode: "auto" } },
  "app/(staff)/settings/calendar/callback/route.ts": { method: "GET", status: 303, location: "/settings/calendar" },
  "app/(staff)/settings/calendar/connect/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/onboarding/files/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/onboarding/files/[id]/route.ts": { method: "GET", status: 403 },
  // Story 21.6: moving from the old receipt app, for admins and finance (receipts-move.test.ts).
  "app/(staff)/settings/receipts/move/file/route.ts": { method: "POST", status: 403 },
  "app/(staff)/settings/receipts/move/step/route.ts": { method: "POST", status: 403 },
  "app/applications/[applicationId]/documents/route.ts": { method: "POST", status: 403 },
  "app/imports/[roleId]/route.ts": { method: "POST", status: 403 },
  // A signed five-minute link, checked against the person it was made for: tested below.
  "app/files/[token]/route.ts": { method: "GET", status: 403 },
  "app/api/auth/[...all]/route.ts": "open",
  "app/(apply)/jobs/[roleId]/apply/send/route.ts": "public",
  "app/(apply)/jobs/[roleId]/opengraph-image/route.tsx": "public",
  "app/(apply)/jobs/[roleId]/profile/route.ts": "public",
  "app/(apply)/jobs/feed.xml/route.ts": "public",
  "app/(apply)/jobs/opengraph-image/route.tsx": "public",
  // Story 20.1: the new hire's own calendar file, by their private link's cookie.
  "app/(apply)/my/first-day/ics/route.ts": "public",
  "app/(apply)/my/forget/route.ts": "public",
  "app/(apply)/my/interview/[interviewId]/ics/route.ts": "public",
  "app/(apply)/my/interview/[interviewId]/pick/route.ts": "public",
  "app/(apply)/my/link-again/route.ts": "public",
  "app/(apply)/my/open/[token]/route.ts": "public",
  "app/(apply)/my/steps/[stepId]/route.ts": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/file/route.ts": "public",
  "app/(apply)/my/welcome-tasks/[taskId]/submit/route.ts": "public",
  "app/(apply)/my/quick-word/route.ts": "public",
  "app/(review)/review/[linkId]/session/route.ts": "public",
  // Story 21.3: place search, closed with the receipt module (receipts-mileage.test.ts opens it).
  "app/(staff)/receipts/mileage/lookup/route.ts": { method: "POST", status: 404, body: { kind: "search", q: "Zebedee" } },
  "app/r/open/route.ts": "public",
  "app/internal/email-events/route.ts": "worker",
  // Story 19.8: everyone signed in gets their own menu numbers, and nothing but numbers (menu-counts.test.ts).
  "app/api/menu-counts/route.ts": { method: "GET", status: 200, numbers: true },
  "app/internal/interview-sync/route.ts": "worker",
  "app/internal/message-release/route.ts": "worker",
  "app/internal/onboarding-reminders/route.ts": "worker",
  "app/internal/posts-write/route.ts": "worker",
  "app/internal/purge/route.ts": "worker",
  "app/internal/text-sweep/route.ts": "worker",
};
