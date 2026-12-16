---
id: 4
type: story
title: "Post to job boards"
parent: epic-website-and-job-boards
covers: [E13-REQ-30, E13-REQ-31, E13-REQ-32, E13-REQ-33, E13-REQ-34, E13-REQ-35, E13-REQ-36]
okrs: []
invariants: [INV-3, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, docs/brand/DESIGN.md]
after: [1, 3]
refined: false
hitl: true
risk: medium
---

# Post to job boards

## Description

Posting a job to a board takes a few minutes. From a listed role, the hiring manager opens **Post to job boards**: every field is ready to copy, each board's post page is one click away, and the apply link is tagged so story 1 records the board as the source. The app remembers where the job is posted, and Needs you reminds the hiring manager to take posts down when the role stops being listed. Nothing is posted automatically (D13-1, R4).

**Data:** one migration, number assigned by BMad HQ: new table `job_board_post`. **Size:** M. **After:** story 1 (source keys and labels in `src/hiring/sources.ts`) and story 3 (apply-by date, pay, `isListed` with date; both edit `src/hiring/schema.ts`, and this story rebases).
**Design:** no UX companion for this epic. Follow [DESIGN.md](../../../../../docs/brand/DESIGN.md) Part 2 and the existing role tabs, Settings cards and Needs you cards.
**Person:** makes a free Indeed employer account and confirms a LinkedIn Company Page admin before the first post; paid boards per hire, by choice (see Person check).
**Measure (epic, not an OKR):** zero board posts still marked live 7 days after their role is Filled or Closed.

## Requirements

- **E13-REQ-30 — One board list in code.** New `src/hiring/job-boards.ts` exports `JOB_BOARDS` in this order. Each has `key`, `name`, `postUrl`, `cost`, `postDays`, `automatic`, `tips`. Each `key` is a source key in `src/hiring/sources.ts` (story 1), so counts match. Prices carry "as of Dec 2026".

  | key | name | postUrl | cost | postDays | automatic |
  |---|---|---|---|---|---|
  | `google` | Google for Jobs | — | Free | — | yes |
  | `website` | Church website | — | Free | — | yes |
  | `indeed` | Indeed | `https://indeed.com/hire/post-job` | Free, up to 3 posts a month | 30 | no |
  | `linkedin` | LinkedIn | `https://business.linkedin.com/talent-solutions/post-jobs/welcome` | Free, 1 post at a time | 14 | no |
  | `churchstaffing` | ChurchStaffing | `https://help.churchstaffing.com/support/solutions/articles/19792-how-do-i-post-a-job-` | $269 a month | 30 | no |
  | `ministryjobs` | MinistryJobs | `https://ministryjobs.com/post-a-job/` | $199 for 30 days | 30 | no |
  | `churchjobsnet` | ChurchJobs.net | `https://www.churchjobs.net/employers/post-church-job-opening/` | From $199 | 30 | no |
  | `churchjobfinder` | ChurchJobFinder / ChurchLeaders | `https://churchjobfinder.com` | About $219 | 30 | no |
  | `churchjobscafe` | Church Jobs Cafe | (none yet; see Notes) | Basic post free | 30 | no |

  - Vanderbloemen is a note under the list, not a row: "Vanderbloemen: a search firm; contact them for a paid search." It links to `https://vanderbloemen.com/jobs`.
- **E13-REQ-31 — Entry point and access.**
  - `posting-actions.tsx` gains a secondary "Post to job boards" link to `/roles/<id>/boards`, after Share. It shows only for users with `role.manage`; `role-header.tsx` passes that as one prop. Posting actions already show only for listed roles.
  - New page `app/(staff)/roles/[roleId]/boards/page.tsx`, with the role header and `noindex` like every staff page. It needs `role.manage`; anyone else gets the refused view, and the refusal is recorded.
  - A role that is not listed (story 3's `isListed`, church date) shows the page with the note "Open the role and take applications online to post it." Every copy control and "Mark as posted" are turned off. "Taken down", edit and undo stay on, so posts can still be taken down.
- **E13-REQ-32 — Board rows.**
  - Each row shows the name, the cost line, and the status: "Not posted", "Posted <Mon D> · ends <Mon D>" (or "Posted <Mon D>" with no end date), "Ended" (end date before today, not taken down), or "Taken down <Mon D>".
  - Each row shows the number of this role's applications whose `source` equals that board's label from story 1's `sourceLabel(key)`, for example "3 applications".
  - A manual board's row expands (a disclosure with `aria-expanded`). Inside, each field has a Copy button that announces "Copied":
    - Title.
    - Location: the role's location; when empty, the church's city and state from `src/core/church.ts`.
    - Employment type: the label, or "Not set".
    - Pay: story 3's `formatPay`, or "Not set".
    - Apply by: "Mon D, YYYY", or "Not set".
    - Description as plain text: the Markdown rendered to text, without Markdown marks.
    - Description as formatted text: copies `text/html` (Epic 12's allowlisted rendering) and `text/plain` together in one clipboard item.
    - Apply link: `<origin>/jobs/<id>?source=<key>`.
  - Fields with "Not set" have no Copy button.
  - "Open <board name>'s post page" opens `postUrl` in a new tab (`rel="noopener noreferrer"`, hidden " (opens in a new tab)").
  - Short tips per board, from `tips`. Indeed: "Choose 'Apply on company site' and paste the apply link." LinkedIn: "Paste the apply link as the external apply URL. Free posts can't repeat the same title within 7 days." Church boards: "Paste the apply link where the board asks how to apply."
  - IF the clipboard fails, THEN the field's text is selected for copying by hand.
- **E13-REQ-33 — Automatic boards.** No copy fields and no marks.
  - Google: "Shows in Google's job search while the role is listed." and a link "Test this job in Google" to `https://search.google.com/test/rich-results?url=<encoded job URL>` (new tab).
  - Church website: "Shows on the church website through the Website kit." with a link to `/settings/website`.
- **E13-REQ-34 — Marks.**
  - Migration `db/migrations/<n>_job_board_post.sql` (with meta), number assigned by BMad HQ. Table `job_board_post`: `id` uuid, `role_id` (references role), `board_key` text (a manual board key, or `other`), `board_name` and `board_url` (text, set only for `other`), `posted_on` date not null, `ends_on` date null, `taken_down_on` date null, `created_by`, `created_at`, `updated_at`.
  - Checks: `ends_on` is null or ≥ `posted_on`; `board_name` is set exactly when `board_key = 'other'`. Unique on (`role_id`, `board_key`) when `board_key <> 'other'`.
  - "Mark as posted" opens a small form: posted date (default today, church time) and end date (default posted date + `postDays`, editable, may be blank). Save records the mark.
  - On a posted row: "Edit" (both dates), "Mark taken down" (date today), and "Undo". Undo on a posted row deletes the mark (back to Not posted). Undo on a taken-down row clears `taken_down_on`.
  - An "Other board" row at the end: name (required, up to 80 characters) and URL (optional, `https://` or `http://` only, up to 500 characters), then the same posted and end dates. Each such post is its own row, shown with its name and a link to its URL. It has no copy fields and no count.
  - Validation messages, on the field: "End date can't be before the posted date.", "Enter the board's name.", "Enter a web address starting with https://."
- **E13-REQ-35 — Needs you: Job posts.**
  - `src/hiring/needs-you.ts`: a pure rule `jobPostReminders(posts, roles, today)` and a reader `jobPostsNeedsYouTx(tx, today)`.
  - **Take down:** a post not taken down, whose end date is null or today or later, while its role is Filled, Closed or On hold, or is Open with its apply-by date passed.
  - **Ending soon:** a post not taken down, whose end date is from today to today + 3 days, while its role is listed.
  - `src/access/needs-you.ts`: `listNeedsYou` adds `jobPosts` to the screen, only when the user has `role.manage`; otherwise it is empty. The `needs_you.listed` details gain `jobPostCount`.
  - `needs-you-home.tsx`: a "Job posts" card, shown only when it has items, also when no applications need the user. Each row: role title, board name, "Take down" or "Ends <Mon D>", and a link "Open boards" to `/roles/<id>/boards`. Take down rows come first.
  - The card does not change the existing Needs you count.
- **E13-REQ-36 — Audit and permission.**
  - Every mark, edit, take-down and undo records an event (INV-9): `board_post.marked`, `board_post.changed`, `board_post.taken_down`, `board_post.undone`. Details: role id, post id, board key, and the dates. No board name or URL text.
  - Reading the boards page goes through `withAccess` with `role.manage` and records `job_boards.viewed` with counts only.
  - Every write needs `role.manage`. A refused write is recorded and changes nothing.

## Invariants & Boundaries

- INV-3 — hidden from outsiders: `/roles/<id>/boards` keeps `noindex`, like every staff page.
- INV-9 — every access recorded: every mark, edit, take-down and undo is audited.
- No applicant data leaves the app. The kit copies only role fields that are already public; counts are numbers only.
- No board API, feed or third-party script. Nothing is posted to a board automatically.
- The board list and prices live in code, not Settings (D13-6).
- No change to role status rules, the job page or the existing Needs you sections.

### Files this story owns

- `db/migrations/<n>_job_board_post.sql` + meta (new)
- `src/hiring/schema.ts` (new table only)
- `src/hiring/job-boards.ts`, `src/hiring/board-posts.ts`, `src/access/board-posts.ts` (new)
- `app/(staff)/roles/[roleId]/boards/**` (new)
- `app/(staff)/roles/[roleId]/posting-actions.tsx` (one link)
- `app/(staff)/roles/[roleId]/role-header.tsx` (one prop)
- `src/hiring/needs-you.ts` and `src/access/needs-you.ts` (job posts section)
- `app/(staff)/needs-you/needs-you-home.tsx` (the card)
- `tests/integration/board-posts.test.ts` (new), extend `tests/integration/needs-you.test.ts`, `tests/e2e/job-boards.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E13-REQ-30 | `JOB_BOARDS` | Every key is a key in `src/hiring/sources.ts`; order as listed | integration (pure) |
| E13-REQ-31 entry | Listed role, hiring manager; interviewer | "Post to job boards" shown; not shown, and `/roles/<id>/boards` refuses and records it | e2e + integration |
| E13-REQ-31 unlisted | Closed role | Note shown; copy and Mark as posted off; Mark taken down on | e2e |
| E13-REQ-32 copy | Expand Indeed, copy Apply link | Clipboard `<origin>/jobs/<id>?source=indeed`; "Copied" announced | e2e (clipboard permission) |
| E13-REQ-32 html | Copy formatted description | Clipboard has `text/html` with the allowlisted tags and `text/plain` | e2e |
| E13-REQ-32 count | Two applications with source "Indeed", one "LinkedIn" | Indeed "2 applications", LinkedIn "1 application" | e2e |
| E13-REQ-33 | Google row | No copy fields; Rich Results link with the encoded job URL | e2e |
| E13-REQ-34 mark | Mark Indeed posted today | "Posted <today> · ends <today + 30>"; one `board_post.marked` | integration + e2e |
| E13-REQ-34 invalid | End before posted; Other URL `javascript:alert(1)` | Field messages; nothing saved | integration |
| E13-REQ-34 undo | Undo a posted mark; undo a taken-down mark | Not posted; back to Posted | integration |
| E13-REQ-34 unique | Mark Indeed twice | Second refused; one row | integration |
| E13-REQ-35 take down | Indeed posted, role moved to Filled | Needs you "Job posts" card: Take down row linking to the boards page | integration (pure) + e2e |
| E13-REQ-35 apply-by | Role Open, apply-by yesterday, post live | Take down row | integration (pure) |
| E13-REQ-35 ending | Listed role, end date in 2 days | Ending soon row; none at 4 days | integration (pure) |
| E13-REQ-35 hidden | No items; interviewer | No card | e2e |
| E13-REQ-36 | Mark, edit, take down, undo by hiring manager; mark by interviewer | Four allowed events with ids, key and dates; one refused event; no row change | integration |
| axe | Boards page with a row open; Needs you with the card, 1280 and 390 | No serious or critical issues | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, open Post to job boards on a listed role, copy the Indeed fields, mark Indeed posted, close the role, and see a Take down item in Needs you that links back to the boards page.

### Person check before the first post

1. Make a free Indeed employer account (15 minutes).
2. Confirm someone is an admin of the church's LinkedIn Company Page.
3. Post one job to Indeed with the kit, then mark it posted in the app.
4. Paid church boards are optional, per hire: $199–$269 per board per month, about 10 minutes each with the kit.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/epic-website-and-job-boards.md, sections Requirements (Story 4), Decisions (D13-1, D13-6), Open questions (E13-Q1) and Person steps
- research — _bmad-output/initiative-hiring-dashboard/tickets/epic-website-and-job-boards/research-website-and-job-boards.md, sections 3 Indeed, 4 LinkedIn, 5 Church job boards
- design — docs/brand/DESIGN.md, Part 2

## Notes

- Deviation: `role-header.tsx` is added for one prop. Posting actions render for every staff user today, and the boards page needs `role.manage`.
- Open question: E13-Q1 (with BMad HQ) — add the denomination's job board? Build the epic's list. Adding a board later is one entry in `src/hiring/job-boards.ts` and one in `src/hiring/sources.ts`.
- Open question: Church Jobs Cafe's post-page URL is not in the research. Its row shows no "Open post page" link until a person confirms the URL; the builder must not guess one.
- Decision (John, 2026-12-16): "Take down" applies to any post still marked posted while its role is **not listed, for any reason**: Filled, Closed, On Hold, past its apply-by date, or Open with online applications turned off. Use `isListed` as the one test.
- Assumption: LinkedIn's default post length is 14 days, the shorter of LinkedIn's two figures (research section 4), so the reminder comes early. Staff can edit it.
- Assumption: ChurchJobs.net, ChurchJobFinder and Church Jobs Cafe default to 30 days; the research gives no length.
- Assumption: "Mark as posted" is off on an unlisted role (no job to post), while take-down, edit and undo stay on.
- Assumption: the Job posts card does not add to the Needs you count, which counts people.
- Assumption: the per-board count includes every application on the role with that source label, archived ones included.
