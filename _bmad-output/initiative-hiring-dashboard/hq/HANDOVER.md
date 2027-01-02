# BMad HQ handover, 2026-12-23

For the session that takes over as BMad HQ. This repository is **public**: keep real applicants, staff emails, account ids and secrets out of every file, commit and PR.

## The job
HQ is the hiring manager's one place for planning, status and questions. It starts builder sessions, answers or relays their questions, reviews and merges their PRs, confirms the deploy, then reports in plain words. It asks the hiring manager only about UX, usability or the purpose of the app.

## Decisions of 2026-12-23
These replace the 2026-12-15 decision "hiring plus onboarding only" (PRD OQ-8; the BambooHR study's decision table; E08 D1 and D6). **The PRD, initiative file and study still say the old thing and need updating.**

1. The app grows into the church's **staff portal**, with modules. People see only the modules they have access to. Hiring manager: "I imagine the app becoming a full on dashboard where you can jump between modules depending on what you have access to"; "a full staff portal with helpful links ot everything our staff need even connections to communications requests and shared reousrces".
2. Onboarding is the first module to make great.
3. Payroll, taxes, benefits and time clocks stay with the current provider.
4. Approved build order ("yes." to the proposal):
   1. **Small portal home**: access levels, Google sign-in, quick links, resources, a Receipts tile that links to the existing receipt app.
   2. **Onboarding**, from the mockups.
   3. **Receipts and mileage** moved in as a module.
   4. Staff records and directory, then time off. Later: documents and reminders, yearly check-ins, offboarding.

## Status, 2026-12-24
Live: portal home with links and news (19.1 to 19.3), the new hire's page (20.1), Onboarding for staff (20.2), tasks for any staff member (20.3). Check-ins (20.4) merged 2026-12-24: onboarding is complete. A hire's private page closes 30 days after the start; the hiring manager was told. Waiting on Google settings: 19.4, Google sign-in.
Current build order: onboarding, then receipts and mileage, then communications requests, then staff records and directory, then time off. This replaces the order in decision 4 above.
Receipts: 21.1 to 21.6 merged (last #294, 2026-12-24), open to Admins, in the old app's look (approved). 21.6: the hiring manager moves the backup on a page in the portal (Settings, Receipts, Move from the old app). HQ checked it against a backup made with the old app's own migrations and zip library: totals and files matched. Before opening: who gets finance access; check place search, one real reading and a large PDF live; the old app read-only at the switch. Module colors (19.5) are live. The hiring manager moved the old app's data on 2026-12-24; HQ checked the counts.
Asked 2026-12-24: "rethink the settings page ux to make it easier to navigate and use", "rethink how we use colors. Right now it it too subtle to tell which module you are in", and on phones Settings in Receipts at the top, not the bottom, so the bar stays balanced. Drawings: `ux-portal-2026-12/proposed-colors-a|b.jpg`, `proposed-settings-1|2.jpg`; HQ recommends A. Also asked: spending on Home (`proposed-home-spending.jpg`, own spending only, beside Ready to hand in, which turns terracotta because espresso now means Communications). Approved 2026-12-24 ("Yes, do that"): option A, Settings and the Home card, as stories 19.6 and 19.7, built at the same time; 19.6 merges first.
Communications (E22): approved to build 2026-12-24. 22.1 The plan merged (#290, migration 0078),  22.3 Staff requests merged (#292, migration 0079). 22.2 To do and design merged (#293, migration 0080). Open to Admins since 2026-12-24. 22.4 Planning Center suggestions needs a key a person makes. Next free: 0081.
Known limit: a candidate or committee link already shared works until it expires or is revoked.
Before merging, also run `tests/integration/e2e-names.test.ts`: browser specs may not share a role title or user name (it stopped the first 20.3 release). The full browser suite shares one database, so some specs fail there and pass alone; rerun a failure alone before calling it a fault.

## Portal home: what was proposed
- Home with module tiles, plus one "Needs you today" list across modules (`ux-portal-2026-12/home.jpg`). Do not show modules that are not built.
- Links chosen by job; requests (communications, facilities, IT, purchases) behind one "I need something" button; resources; people; pinned news. Link to the tools in use; build our own only where nothing works well.
- **Access first.** The lowest app role today, `interviewer`, can view and search candidates. A plain staff level must see nothing of hiring. App roles are a Postgres enum (`app_role`); permissions are decided only in `src/identity/permissions.ts`; the menu is built in `app/(staff)/layout.tsx`.
- **Sign in with Google** for church Workspace accounts, beside the emailed link. It needs OAuth settings only a person can make. Accounts stay invite-only: a Google sign-in must match an existing active user.
- Decided 2026-12-24: the staff portal moves to staff.ccconbell.com (story 19.13); job pages stay on jobs.ccconbell.com. HQ has no access to Cloudflare Pages: the hiring manager adds the custom domain there, and the record at Hover. DNS cannot move; nothing may be bought.
- Still to ask, without blocking the build: which tools staff use most, how communications requests arrive today, who will own the links and news.

## Onboarding: what was proposed
Mockups with made-up people: `ux-portal-2026-12/{hire,staff,home}.jpg`, source `mockups.py`. The hiring manager did not ask for changes to them.
- New hire's page: countdown, a personal note, one next task at a time, first day by the hour with a calendar file, people they will meet with a buddy, good-to-know answers.
- Staff side: an Onboarding module listing every new hire; phases before day one, first day, first week, first 90 days; tasks owned by a person; background check as an onboarding task; 30, 60 and 90-day check-ins; a quick question to the hire.
- Epic 8 already built the base (checklist, welcome page, hire's tasks, two reminders). It has never been used with a real hire. Its open items are in its retrospective; F6 there (welcome link deleted early) reads as fixed in `pruneApplicantLinksTx`. No company files are uploaded, so the two "read and acknowledge" tasks have nothing to read.
- Needed from the hiring manager: staff handbook, child-safety policy, a welcome note, a normal first-day schedule. HQ offered to draft the last two.

## Receipts app
`Wilkejd24/receipt-tracker` (public, read only so far). Next 15, SQLite and files on a Railway volume, own email and password logins, admin and user roles, Claude reads receipts, mileage, PDF and spreadsheet exports, about 11,500 lines. Moving it means Postgres instead of `better-sqlite3`, R2 instead of disk, replacements for `sharp` and `heic-convert` (native modules do not run on Workers), and a careful data move. Each person must see only their own receipts and trips.

## Privacy finding
One real applicant's name was used in import examples, tests and planning notes. Replaced on main in #273. It **remains in the git history and in old branches**. Not cleaned: rewriting history needs the hiring manager's go-ahead. Making the repository private would hide it, but check first what that does to the `preview` GitHub environment and to free Actions minutes; the hiring manager was told not to switch it yet.

## Standing rules
- "I want this built with as little input form me as possible. Unless it effects UX, usability, or the purpsoe fo the application".
- 2026-12-24: "start on receipts and mileage next". Moving the receipt app in is now chosen; purchases still are not. Plan: `tickets/epic-receipts-and-mileage/`, mockups `ux-receipts-2026-12/`, approved the same day: "Build it like that, with the Finance page". Still to ask: who in finance gets access.
- 2026-12-23: "you have full permission to execute any action you need to. You do not need to ask me to proceed. Only ask me on design decisions or functionality decisions or priotirity decisions". So merges and releases go ahead without asking. Things they ruled out earlier (rewriting git history, making the repository private, moving the receipt app in, purchases) stay out unless they choose them.
- HQ merges PRs itself. Builders run on **Sonnet**, with tests limited to what they change: typecheck, lint, touched tests, touched e2e specs once in the foreground, never the full e2e suite, no polling loops, at most one edge-case review, screenshots only for UX work. Full vitest once for migrations or access-layer work. HQ may make small changes itself.
- Which model, hiring manager, 2026-12-26: "make sure new threads run on sonnet not opus. Only the HQ thread runs on opus", then "yes design threads cna use this model but  then they need to open a build thread using sonnet." So: a **design** thread may leave `model` out (it copies HQ's). It stops once the design is agreed and the stories are pushed. The **build** is always a new thread with `model: "sonnet"`, risky work included, with its own branch. The design thread doesn't build. HQ opens the build thread, because it gives the migration number and the order; the design thread sends HQ the head and the exact words of the agreement. Every design brief says this.
- No paid services. The database sleeps after hours by choice: no keep-warm pings.
- Candidates never see hiring steps or stages, never get copies of their replies. No email goes out unless a person presses Send, except the agreed automatic ones. No AI scoring of people. The AI post writer gets public job text only.
- No SSN, bank, tax or health data.
- Real people's data now lives in production. Take care with migrations.
- Migrations reach production only through CI. HQ gives each builder its number. Last merged: 0077 (receipts base). Reserved: 0078 (`when` 1800400000000) for 21.2 and 0079 (`when` 1800500000000) for 21.3, only if they need one. The whole vitest suite in half the time: `hq/tools/vitest-shards.sh` (three databases at once). Never edit a merged migration.
- Builders never touch Cloudflare, Neon, Google, Resend, Hover or GitHub settings, and send questions to HQ, never to the hiring manager.
- Secrets are never pasted in chat or printed; the hiring manager puts them into Cloudflare.
- The hiring manager likes to see mockups before a new look is built, and short, plain messages.

## How HQ works
- Merge: `gh api -X PUT repos/Wilkejd24/hiring-dashboard/pulls/N/merge -f merge_method=merge -f sha=<head>`. Push to main runs test, migrate, deploy, about 8 to 15 minutes; a new merge cancels a pending run.
- `hq/tools/waitmain.sh <sha> "<label>"` waits for a deploy (run in the background). `pt.py <account> <hours>` reads page times. `use.mjs` counts feature use, given a connection string file that is deleted afterwards.
- Local tests: `pg_ctlcluster 16 main start`, then stop. After moving pages run `npx next typegen` before `tsc`. Two vitest runs share one database: run them in one command.
- Run `tests/integration/log-fields.test.ts` when a console line changes.

## Open
- **Speed round 3 close-out**: done with round 4 (story 19.12), which has the 24 December numbers and removes the `page_timing` log at its end.
- Lawyer's answer on keeping hired records (OQ-4), needed before permanent staff files.
- Check that the free database plan holds once all staff sign in.
- Not approved, only proposed: go-live practice run, backup and restore check including files, interview guide, reference checks.
- Small: `interview.synced` audit events with no actor are noise.
- With the hiring manager: post both jobs, add a second admin, upload policies, Safari checks.

Threads (hiring manager, 2026-12-24: "This was really meant to be a management thread"): HQ plans, tracks, reviews, merges and brings decisions; it does not design or build. The Communications rethink (`ux-comms-rethink-2026-12/notes.md`) and the security review each have their own thread, where the hiring manager talks to them directly. Security findings that are not fixed yet never go into this public repository.

Next after 19.6 and 19.7: 19.8, notifications in the menu (asked for 2026-12-24). Its Requests count must fit whatever the Communications thread designs.

2026-12-24, later: 19.6 merged (#296). 19.7 is #297, catching up with main, then review. Security review done in its thread; its fix PR is reviewed and merged by HQ; what is left open is kept in that thread, not here. Communications rethink: that thread reports the design agreed and builds 22.5 and 22.6; migration 0081 is reserved for it, next free 0082. Then 19.8.

Move from the old app (hiring manager, 2026-12-24): "all the staff have hteir reciepts and mileage imported already. yes limit it". Admins only from now, through the permission `receipts.move`, in the security thread's PR. With everyone moved, the page can go when the old app is switched off.

Asked for 2026-12-24: 19.9, the leaving step (starts when 19.7 is merged; to be taken over by the later offboarding module), and 21.7, reviewing receipts inside Finance (building on `claude/finance-review`).

Asked for 2026-12-24: "we need to build a new walkthrough for the app for new staff" (19.10). It has its own thread, on `claude/staff-walkthrough`: drawings first, building after #297. 19.6 and the security fixes (#298) are merged; 21.8 (one Spending switch) builds on `claude/spending-switch`. Staff are invited only after the walkthrough, unless the hiring manager says otherwise.

Dark mode (hiring manager, 2026-12-24: "also rehtink light/dark modes. The app looks great in light mode. Not so great in dark."): the app has none; the dark they see comes from outside it. 19.11, own thread, on `claude/dark-mode`: drawings first. Merge it after the screens now being changed.

21.8 (one Spending switch) merged as #300.

Migrations: 0081 Communications thread, 0082 walkthrough (19.10); next free 0083.
Walkthrough (19.10): the hiring manager chose practice on a made-up receipt, and asked for a short walkthrough in each module the first time it is opened. Look and order still to be agreed in that thread. It builds after #297 is in main.
#298 (security fixes, Move for admins only) is live.

Merged 2026-12-24: #302 (two regression checks), #299 (21.7 Finance review), #297 (19.7 Settings), main b90bd5d2. 2,282 tests passed on the three together.
19.9 (leaving step) starts now; it may use migration 0083. Dark mode's look is agreed ("Build this look") and is being built: staff screens only, choice kept in a cookie, no migration. Walkthrough order agreed: Home and Receipts first; each later module gets its own story.
#301 (22.5, 22.6 Communications) waits for HQ's review. 19.8 (menu numbers) starts after it.

Merged 2026-12-24: #303 (release tests in three parts: one machine hit the 15-minute limit and stopped 4d3d659b; nothing was deployed) and 22.5, 22.6 Communications (#301, migration 0081), which came in through HQ's branch because GitHub saw a conflict that git did not. 19.8 (menu numbers) starts now; Communications' count is `countRequestsForMenu`.
19.9: Finance also gets a card "Not handed in, from people who have left", since only admins can open Settings > People.
Communications is open to admins only: someone given a job there who isn't an admin can't see it until it opens to everyone.
Branch `claude/bmad-hq-portal-ci` was pushed by mistake and can be deleted; its one commit is in main.

Migrations: 0083 leaving step (19.9), 0084 Communications 22.7 (design steps move from the plan's item onto the request); next free 0085. They must merge in order, or be renumbered.

Migration order changed 2026-12-24, because 22.7 is ready first: 0082 Communications 22.7 (#306, `when` 1800800000000), 0083 leaving step (1800900000000), 0084 walkthrough (1801000000000); next free 0085. #305 dark mode merges before them. After it, staff screens may have no fixed colors (`dark-colors.test.ts`).

Dark mode (#305) merged as ba8f1b22. Story 21.9 "Here always works" written 2026-12-24 from the hiring manager's report; branch `claude/here-always-works`, no migration.

Order changed again 2026-12-24: 22.7 (#306) is on hold; the hiring manager asked in its thread whether approving drafts in the portal doubles their review with the design team. Now: 0082 leaving step, 0083 22.7, 0084 walkthrough (may go ahead of 22.7 if ready first).
Final order: 0082 leaving step, 0083 walkthrough (built, waiting only for its number), 0084 22.7 (on hold).

State 2026-12-24, 13:40 UTC. Dark mode is live. Gentle motion (19.14): the hiring manager chose "Livelier" in its thread; it replaces 19.6's rule that the frame changes color at once. It is built after 19.8 and 19.10. Menu numbers (19.8, #308) went back: lighter counts, read at most once a minute, and waiting requests counted on To do. Here (21.9, #307) waits for tests and the words "Current location". Speed round 4 (19.12) measures only until 19.8 and 19.10 are in. #306 (22.7) passed the full suite on a9d7bf45 and is on hold.

22.7 (#306) is off hold, 2026-12-24: the hiring manager settled it in the Communications thread. Drafts are reviewed and approved only in the design team's own system; the portal shows To send, With the design team, Done, and an optional facts check. Head f80edd83, read by HQ; still to renumber to 0084 after 0082 and 0083, then a full run. Next there: one Requests list in place of To do and My requests; the menu's number then sits on Requests. Leaving step (#309, b8bc9f3d) read by HQ, in its full run.

2026-12-24, 13:52 UTC: "Here" (21.9, #307) is live. The leaving step (19.9, #309) is merged as 5490f6fc with migration 0082, being released. Next: walkthrough (0083), then 22.7 (0084). staff.ccconbell.com resolves and serves the app; nothing uses it until `STAFF_URL` is set (19.13).

Staff address (19.13, #310), read by HQ. DNS and the Pages domain are done. Checked live, 2026-12-24: the app sees the visitor's real host on staff.ccconbell.com. To switch, after #310 is live: (1) the hiring manager adds `https://staff.ccconbell.com/settings/calendar/callback` to the Google client, keeping the old one; (2) HQ sets `STAFF_URL=https://staff.ccconbell.com` and leaves `BETTER_AUTH_URL` alone; (3) the README checks; (4) staff are told, and sign in once more. To undo: remove `STAFF_URL`. No "On staff?" link on the careers page. The leaving step is live. The single Requests list (22.8) is in #306.

2026-12-24, 14:21 UTC: `STAFF_URL` is set on the live Worker (a secret, like `BETTER_AUTH_URL`); staff.ccconbell.com is the staff address and both hosts were checked. Undo: delete that secret. Menu numbers (19.8, #308) merged. Speed round 4: PR A (Home streams, hourly session check) started; PR B (one transaction per module, menu read included) after the walkthrough is in.

2026-12-24: the hiring manager confirmed sign-in on staff.ccconbell.com works, and says they opened Receipts to all staff. Walkthrough (19.10, #311) merged. Asked for a way to go through the walkthrough again: 19.19 "Start over", with the walkthrough thread, branch `claude/walkthrough-start-over`. Module walkthroughs are 19.15 Hiring, 19.16 Onboarding, 19.17 Finance, 19.18 Communications, waiting for their feedback on the first one.

2026-12-24: the old receipt app's button is removed from Home on the live site (the hiring manager: "Remove the old button"). To put it back: Settings, Home page, add a button. The old app itself is untouched and still takes receipts; making it read-only is still to be decided.

2026-12-24: walkthrough (19.10) is live, 0083 applied. Finance: "just me for the finance page"; already so on the live site, nothing to change. Only two active people have portal accounts, so everyone else must be added in Settings before any message to staff; the moved receipts and trips belong to those two only.

Asked for 2026-12-24: "we'll need a new logo for the app. Especially since it's a saved webapp on phones." Story 19.20, own thread "Portal logo and app icon", branch `claude/portal-logo`: drawings first, then the build (staff portal only; the public pages keep the church's symbol). Best chosen before the rest of the staff are invited, since a saved icon does not always update by itself.
Receipts: the hiring manager confirmed only two people used the old app, and both have everything in the portal.

2026-12-24, hiring manager: "we aren't going to be suing the ifnance function right now so lets disable it." Finance access is off for everyone on the live site, so the page, its menu entry and its counts are gone. Nothing deleted; back on through Settings, People, the person, finance access. 19.17 (Finance walkthrough) is on hold. Open question put to them: staff screens still say finance sees hand-ins and pays people back; how is that done meanwhile?
Portal logo (19.20): "the clipboard" chosen, name "CCC Staff"; the saved icon opens in the browser until sign-in works in its own window. Question put to them: a sign-in code in the email (own story, own security review).

Receipts without Finance (21.10, branch `claude/receipts-no-finance`): also "for staff it should not show paid back since that is a finance function". Correction: the three imported hand-ins are finished, none waits. HQ's log entry for turning Finance off is named `user.finance_access_changed`; the app's own name for it is `user.finance_access_off`. Requests list (22.7, 22.8, #306) is live with 0084.

2026-12-24, hiring manager, on what handing in does without Finance: "Regarding receptis: Again i'm going to point you back to the original app and how it functioned." Decided: as the old app did. Create PDF marks the receipts handed in, with Undo; mileage has its own report on the Mileage screen. Story 21.11. For receipts and mileage, the old app decides how things work as well as how they look: check it before asking. #313 (Communications calendar, 0085) merged as 80023769.

Emailing the PDF to the office is part of 21.11 (hiring manager: "yes we emailed it all the time"). It sits beside Create PDF, and an admin sets the church's address once. Migration 0086 is taken by 21.11; next free 0087.

2026-12-24, live: Communications calendar and Planning Center (22.9; the hiring manager connected it, 29 events came in) and the clipboard icon (19.20). Hiring manager: "I'd prefer the short code sign in so the app looks better on a phone." Story 19.21, own thread, own security read before release. Until then phones keep "Open as Web App" off. In review: #315 (21.10), #317 (22.10), #316 (19.12 part A), released in that order.

2026-12-24: #315 (21.10) merged as 07ea2e5d. 21.11 is in its own thread, with migration 0086. Hiring manager: "since we're a small staff i'd rather set module access individually and then permissions based on the module." Story 19.22, own thread, drawings first, migration 0087 when built.

2026-12-24: 21.10 is live. #317 (22.10) merged as 393835dc. 19.22's design is agreed and being built; when it ships, new people get Communications (view and ask) from the start, so Home's old request button goes at the same time.

Asked for 2026-12-24: "can we use our designer and design skills added before to rethink the module logos." Story 19.23, own thread, drawings first.

2026-12-24: 22.10 and 19.14 (gentle motion, #318, f3508ad0) are live. The hiring manager on the motion: "the motion is too much, it's not soft enough", "it doesn't look liek the demo you showed me". Its thread is open again: compare the real portal, with its loading screens, to the demo, then soften and show before release. Lesson: demos of motion must use the real portal with real waiting times.

2026-12-24: page motion undone on main (#320) until a softer version is approved from a recording of the real portal. Module logos (#319) approved by the hiring manager; waits for #316 and a merge of main.
Quick add in Communications, hiring manager: "i need to be able to add things that need to be communciated without haveing to go through the full rewuqest process." With the Communications thread, before the deadlines page: an Add button for people who handle Communications, straight onto the plan. Staff still use the request form.

2026-12-24: story 19.24, a welcome email for a new person ("it did not email them any information on how toaccess the portal"). Own thread. Send the one for the person already added only when the hiring manager presses it on their page.

Asked 2026-12-24: "i'd love if every time you hover over a button on the menu it would change to that moduels color." Story 19.25, with the Module logos thread after #319: a page to try first, only the button under the pointer, a soft color fade.

2026-12-24: motion off (#320) and speed part A (#316) are live. Module logos (#319) go out with steadier tests: `textOf` in `tests/integration/helpers.ts` leaves out random ids and times, which twice stopped a release by looking like a name or an amount. Next: welcome email (#321). Connections in Home's read are not capped, by choice.

2026-12-24: 21.11 (#323) read by HQ, good; waits its turn after #321. Then 21.12, the other differences from the old app, with the same thread. Emailing near the size limit uses most of the server's memory: part B's smaller photos help; watch the first large email.

Migrations: 0086 is 21.11 (#323), 0087 is 19.22, 0088 is 21.12 A (saved filters). Next free: 0089. 21.12 has two threads: A on `claude/receipts-rest`, B on `claude/receipts-photos`. A builder can push only to its own branch: a new branch needs a new thread.

2026-12-24: module logos live (e3b02080). 19.21 sign-in code is built (#324), server side read by HQ, sound. Release order: #321, #323, #324. After #324: the hiring manager tries the full-screen app on their phone (list in the 19.21 thread's report).

2026-12-24, speed round 4: part B of Home dropped (121 to 105 statements, no visible gain); capping read connections stays a later option. Finding: every loading screen holds at least 300 ms, so quick pages wait and change twice. The thread removes the stand-ins where pages are quick and marks the pressed entry at once; the gentle motion thread builds on that. Next in line there: `/api/menu-counts` and Calendar.
Asked the hiring manager: is the old app's iPhone shortcut still used (skip it is HQ's advice)?

2026-12-24: welcome email (#325) and Create PDF and Email it (#327, migration 0086) are live. #326 (smaller photos in the PDF, waiting photos sent from any page) released after them. Next: #324 sign-in code once it has merged main; then 21.12 A.

2026-12-24: #328 (smaller photos) live. Gentle motion: its thread reports the hiring manager answered "Sure" to the softer version's recording. Order: speed round 4's stand-in change first, then motion fitted to it; shown again before release if it looks different. Tell that thread when the speed change is on main.

2026-12-24: 19.22 (#329, migration 0087) read by HQ and approved; full tests running. On release: ask the hiring manager to change nobody's access while it goes live; afterwards compare levels with roles (counts), then remove Home's old Communications request button. Nobody can turn on Finance for themselves after it: another portal admin does.

2026-12-24: 19.22 merged (#331, 0087). An admin had turned Finance on for one person in Settings; the hiring manager said "Turn Finance off", done with a log entry. Menu hover is 19.25 (#330, "Home only"), next to release. 22.11 (the Add window, agreed) is building with migration 0089; 0088 is held by 21.12 A and must reach main first. Softer motion: "Still right"; waits for the speed branch.

2026-12-24: 19.22 is live, 0087 applied; everyone's levels match what they had (checked by counts). Home's old Communications request button removed with a log entry.

2026-12-24: 19.25 menu hover (#332) and 21.12 A (#335, migration 0088) are live. Next: 19.21 sign-in code (#324, head 009e89af, read and approved, tested together with 21.12), then 22.11 the Add window (#334, 0089, read and approved), then speed round 4, then the softer motion.

2026-12-24: 19.21 sign-in code and full screen (#337) are live; not yet tried on a real phone. Its thread starts the agreed follow-up PR. 22.11 (#334, head be7e0215, 0089) is in HQ's full tests. #336 (faster page changes) is read; its thread merges main and sends a new head. After those: menu counts and Calendar reads as a separate PR, then the softer motion.

2026-12-24: 22.11 the Add window (#338, migration 0089) is live. Next free migration: 0090. Next release: #336 faster page changes.

2026-12-24, hiring manager: "Remove the four buttons" (the module tiles on Home; the menu has them). Story 19.26, own thread, branch `claude/home-without-buttons`. #339 (sign-in follow-up, 4c4c05e7) is approved and in HQ's full tests.

2026-12-24: the hiring manager agreed the Communications deadlines settings page in its thread ("Build deadlines page"). Story 22.12, migration 0090 reserved for it. Next free: 0091.

2026-12-24: #339 (#340) and the faster page changes #336 (#341) are live. module-colors failed once in HQ's run at its accessibility scan right after a page change, then passed 14 of 14; the speed thread looks for the cause. Check live page times with pt.py from 2026-12-25 on. 22.12 deadlines page (#342, 1192c415, 0090) is approved and in HQ's full tests. The softer motion thread fits its work onto page-change.ts.

2026-12-24: 22.12 deadlines page (#344, 0090) is live. Next free migration: 0091. #343 (19.26, Home) went back for one correction: when "Nothing needs you right now." shows. #345 (softer motion, b562d680) is read and approved as code, in HQ's full tests, and waits for the hiring manager's word on the new recording. The speed thread first fixes a new page opening at the old scroll position on phones, then menu counts, Calendar, and the Worker's start-up.

2026-12-24: live: the scroll fix (#347: a new page starts at its top, Back returns to the list's place) and 19.26 Home without the module buttons (#349; #343 closed, its last commit was not wanted). The hiring manager answered the new motion recording in its thread: "Go live"; #345 (softer motion) and #348 (tests only) are in HQ's full tests together. Next: speed thread's menu counts and Calendar, then the Worker's start-up.

2026-12-24: 19.14 softer motion is live (#350, with #348). To turn it off again: revert that merge. The motion thread stays open for the hiring manager's first impression.

2026-12-24: live (#352): lighter menu numbers and Calendar (#351), and Email it pressed twice now says it was sent both times. Start-up look done: a cold start costs about half a second locally; decided to change nothing (the other options gain little or touch sign-in). Left of the speed round: read real page times after a normal day (`hq/tools/pt.py`), send the speed thread what is still slow, then remove `page_timing`. Next free migration: 0091.

2026-12-25: the hiring manager confirmed the sign-in code works on their phone. They want micro interactions like those in a reel; the link they sent plays a different kind of video, so HQ asked for the right one or a description. Nothing is started; it goes to the motion thread (19.14) once it is clear, with a recording before any build.

2026-12-25: the right reel came: six animated menus. Story 19.27 (small interactions) went to the motion thread: a recording first, of the + button growing into its sheet, search dropping from the top bar, and rows arriving softly inside those. HQ left out the ones that hide the menu behind a button. The hiring manager picks from the recording; no build before that.

2026-12-25: 19.27 decided. The hiring manager on the recording: "Whatever you recommend". HQ chose all three as recorded: + grows into its sheet, the menu under the name, and search (opens from the top bar on phones, results inside the portal). Communications' Add stays as it is; no results while typing. The motion thread finishes it and opens a PR.

2026-12-25: 19.27 (#353, 1332ff61) is approved and in HQ's full tests. Code that changes the page itself must call `mayLeave()` (app/(staff)/leaving.ts) first. To decide with the hiring manager, as one story: ask about unsaved work also on the browser's own Back, and on the receipts, mileage and communications forms, which never ask today.

2026-12-25: 19.27 small interactions are live (#354). Asked and not yet answered: the wider unsaved-work warnings.

2026-12-25, hiring manager: "Here's more ui input." (two screenshots of a reel with six polish rules: frosted bar, concentric corners, optical centre, tighter big type, icons as heavy as text, grow not pop). Story 19.28 went to the motion thread: before and after pictures first, then they choose. Still unanswered: the wider unsaved-work warnings.

2026-12-25, hiring manager, after 19.27 went live: the motion isn't smooth. The motion thread measures frame times on a slowed phone and fixes the cause before 19.28 (a smooth plain fade beats a growing shape that stutters). Their phone seemed to be in Low Power Mode, which may lower the frame rate; not proven.

2026-12-25, hiring manager: "Yes add the warning". Story 19.29 (ask before typed work is lost, also on Back) has its own thread, branch claude/unsaved-work. No migration.

2026-12-25: the motion thread found why it stutters (search laid out the page each frame, the growing shape repainted each frame, page changes started during the first drawing); the fix uses opacity and transform only and drops the growing shape. 19.28: the thread reports the hiring manager's answer as "Build the new hi takes", read as its picks: frosted bottom bar, fitted corners in the switches, heavier line icons, tighter large amounts; not the optical centre and the "saved" message. Smooth motion is a PR of its own first.

2026-12-25, hiring manager: "Then we need speed improvements. Still slow switching between modules". Live, median: switching costs 0.3 to 0.6 s on the server, mostly the Worker's own work (180 to 450 ms), not the database. Speed round 5 went to the speed thread: hold opened modules in the browser's memory and refresh behind, fetch the menu's pages ahead, profile the Worker. It sends HQ a plan first; released after the smooth motion.

2026-12-25: speed round 5 plan agreed with the speed thread. Most of a click's work is talking to the database (Home: 113 statements, 10 connections). 1: menu pages held in memory for at most 5 minutes, shown at once and refreshed behind, dropped on sign-out, a save or a refusal. 2: only page code is fetched ahead, never data, because reads write "viewed" lines. 3: fewer statements and connections, first. 4: a lighter Calendar. HQ accepted that someone just turned off may see their own earlier view for under a second. Smooth motion (19.30, #355) is in HQ's full tests.

2026-12-25, speed round 5, order changed after the thread's correction (repeated reads are only about 6% of Home's): holding pages first, then Calendar, then page code ahead; fewer statements or connections only if measured worth it afterwards.

2026-12-25: smooth motion (19.30) is on main (#356, efb8acaa). 19.29 (#357, 1b7c0318) is read and good; it went back for a check in WebKit, a merge of main and one renamed button in receipts-rest.spec.ts. Next after it: 19.28 polish, then speed round 5's held pages.

2026-12-25: smooth motion is live (#356). First speed change is on main (#359: one write per database statement). Held pages change method: a picture of each menu page, in memory for at most 5 minutes, is shown on the press while the real page is read as today; links in it work, the rest waits for the real page. Asked the hiring manager: does the motion feel smooth on the phone now?

2026-12-25: 19.29 (#357, 7bde793c, checked in WebKit, where a real bug was found and fixed) and 19.28 polish (#360, 6d34d566) are approved and in HQ's full tests together. After release ask the hiring manager to try on the iPhone, in Safari and installed: half-fill a trip, swipe back, No, swipe again, Yes.

2026-12-25: 19.28 and 19.29 are on main (#362, 9e287183). Held pages (#361) went back: a picture that was rebuilt after 0.4 s, a hard cut without the soft change, the bars' color at the press, a press done for someone only within 2 s, and checks with 19.29 and the see-through bar. The Calendar's size follows as its own PR.

2026-12-25: held pages (#361, ad447aa1) are on main as 6ace43f6 (#363) after 2,639 tests and 24 browser specs. The hiring manager asked: "tell me when the faster return is live". Next from the speed thread: page code fetched ahead for first visits, its own PR. The Calendar's size was measured and dropped. After a few normal days: read live times with pt.py, then remove `page_timing`.

2026-12-25: page code ahead (#364, 67a10891) is on main as d7967cd7 (#365). The one 8 s Receipts click: the app waits once and never retries (checked in the code and locally); the slowness was in the database or the connection to it. Nothing built; if it happens again, add each connection's first statement time to `page_timing`. Next for the speed thread, after a few normal days of live numbers: fewer connections on Home, the guard test, removing `page_timing`.

2026-12-25: page code ahead is live. #366 (guard tests: database statements for Home, Today and the menu in CI; script sizes as a browser spec, `page-scripts`, to run with HQ's specs) is merged, tests only. Speed round 5 waits for live numbers after a few normal days.

2026-12-26, hiring manager, with speed round 5 live: "There's a delay between when you select a module and it changes and when the menu changes." Cause: the menu's open module, its fill, the phone's tabs and the top bar follow the address, which changes when the page arrives; only the mark (and, with a held picture, the colors) followed the press. With the speed thread: the whole frame changes once, at the press.

2026-12-26: the menu at the press (#367, 44b9d37b) is on main as 9106d846 (#368) after 2,641 tests and 23 browser specs. Next from the speed thread: more in the temporary `page_timing` line (first answer per connection, slowest statement, idle seconds), because a wait of several seconds happened twice on the live site (Receipts 8 s, Today 5.7 s).

2026-12-26: the longer `page_timing` line (#369, 51cff931): `connectMs`, `firstAnswerMs`, `slowestStatementMs`, `sinceLastAskedS`. `hq/tools/pt.py` prints each page that took 2 s or more in full. In HQ's run migrations.test.ts "releases its advisory lock" failed once with "permission denied to terminate process": DROP DATABASE ... FORCE met a background process of Postgres in the scratch database. Passed 5 of 5 alone; not from the change. If it comes back, retry the drop in the test.

2026-12-26: the hiring manager confirmed the menu at the press: "Changes right away". Still open: the back swipe from a half-filled form on their iPhone (19.29).

2026-12-26: the hiring manager tried the back swipe on their iPhone: "Words stayed". 19.29 is done. Its thread and the sign-in code's (confirmed earlier) are finished. Next in the build order: staff records and directory, then time off.

2026-12-26, hiring manager: "Start the drawings" for the staff directory and records. Epic 23 (`tickets/epic-people/epic-people.md`), with its own design thread. Permanent staff files wait for the lawyer (OQ-4); the directory does not.

2026-12-26: the directory is dropped: "I'm nout sure why we are building a directory. We are a smalls taff. Seems unecessary". Its thread is stopped. For HQ: before offering a module from the old build order, say which problem of theirs it solves and ask how they do it today.

2026-12-26: staff records set aside too ("Set records aside"); epic 23 rests and its thread is archived. Asked, not answered: how staff ask for time off today and whether that causes trouble. No new module until they name a problem; improving what is in use comes first.

2026-12-26, hiring manager: "run through the bmad process to do research of things we may need/use." Own thread, "What the portal needs next": Mary's research, starting from how the staff work today, then outside practice, then each idea tested; ends in a short ranked list with a "leave it" list. Nothing is built from it without their choice.

2026-12-26, hiring manager on time off: "and yes, right now staff just send an email, but there is no real tracking and it's not always clear to solmeone who is off when and if htere is overlap." A confirmed need. The research thread looks at it first (is a shared calendar enough, what is the smallest version that works); then drawings, once they say so.

2026-12-26, read from the live site, counts only: a handful of accounts exist and only two people have signed in; no onboarding has been started. The rest of the staff are not in yet. Told the hiring manager, and the research thread. Time off only works once everyone is in.

2026-12-26: `research-portal-needs/research-portal-needs.md` is in: time off (small version), then getting the staff in a few at a time, then three things without building. Shown to the hiring manager, no answer yet. Open: whether to draw time off, who approves it, and what holds back inviting staff. Epic number for time off: 24.

2026-12-26, hiring manager: "Draw time off". Epic 24 (`tickets/epic-time-off/epic-time-off.md`), with its own design thread.

2026-12-26, hiring manager on who approves time off: "Right now it's one person for all." Passed to the Time off thread.

2026-12-26, time off: the hiring manager agreed to the drawings, one backup beside the approver, and two automatic emails ("you have a request", "you have an answer"): "Yes to all of it". Building in the Time off thread, migration 0091, two PRs: 24.1 with 24.2, then 24.3 with 24.4. Next free migration 0093 (0092 is for story 22.13, attachments on a communications request). After release an admin chooses the approver and the backup in Settings; until then nothing shows.

2026-12-26, hiring manager: "also your builds are taking longer and longer". Measured: a release on GitHub takes about 7 to 8 minutes, no longer than before (13 to 15 for a stretch on 2026-12-24). What went wrong in the time off build: `playwright test home` ran all 173 browser tests, since "home" matches `/home/user/`. Every brief from now on names `hq/tools/specs.sh <exact names>`. Every check stays; what may be saved is running the wrong ones, building the app once per spec, and running parts one after another.

2026-12-26: epic 25, readable code (the owner's rules, `CLAUDE.md`). Every brief says: read CLAUDE.md first. No PR may add a file to `scripts/long-files.json` or raise a number.
2026-12-26: story 22.13 attachments: "Ready to build". Own Sonnet build thread, migration 0092.

Threads open 2026-12-26 (Sonnet): attachments build `claude/request-attachments` (0092); readable code A `claude/readable-hiring-screens`, B `claude/readable-hiring-data`, each sending several small PRs. Time off part 1 in its own thread (0091). To open later: time off 24.3 with 24.4, readable code C and D, the move, the tests.

2026-12-26, afternoon: #372 (sign-in split) live. #374 (time off step 1, 0091) merged as 252f6017 and releasing; tell the hiring manager when live: an admin chooses approver and backup in Settings, Time off, until then staff see nothing. Second half (24.3, 24.4) is built by a Sonnet thread on `claude/time-off-whos-off`. #373 (onboarding split) was tested together with #374, all green: merge it next. #376 (attachments, 0092) read; its builder merges main and fixes who may remove a file through "Change it"; then the full check, then release. #375 (core split) read, holds until #376 is on main. Next free migration 0093.
Checks: `hq/tools/specs-lanes.sh` runs named browser specs in two lanes, each with its own database; `specs-alone.sh` one after the other. Several specs on one database fail for lack of an admin or a sign-in email. A lane without a network card makes the browser say offline, and then links do nothing.

2026-12-26: time off step 1 is live (0091 applied); told the hiring manager to choose approver and backup in Settings, Time off. #373 merged as d2fa83d3, releasing.

2026-12-26: #373 live. #377 (apply form, role setup split) merged after a full check together with #376. #376 waits only for Home's script to come back under 225 kB (it reached 226). Then #375. Part B's next splits (comms, hiring, access) are ready locally.

2026-12-26: #376 (attachments, 0092) merged as 4b238f0b, releasing; tell the hiring manager when live. #378 (profile, board and role actions split) in full check with 33 specs, then merge. Then #375. Epic 25 part D (Communications) may start once attachments are live; part C (Receipts, Settings) may start now that time off step 1 is in, but keep off app/(staff)/time-off.

2026-12-26: #379 (time off step 2: Who's off, everyone's calendar, changing, cancelling, adding; no migration; head 73816278) is read and approved; full check runs after #378's. Once live, tell the hiring manager, and that days still in Planning Center are added by hand once.

2026-12-26, hiring manager: "For time off there is no need for a backup. The approved approved their own requests." Story 24.5, migration 0093, goes into #379 before it is released (so the "backup" in the line above no longer holds). Next free migration is 0094. Later: a migration that drops `time_off_settings.backup_id`.

2026-12-26: #376 attachments live, hiring manager told. #378 merged (ba7a33bb), releasing; epic 25 part A done, its thread archived. Next: #375 (part B: core, records, platform, comms) after it merges main, then B's hiring and access PRs, then parts C and D in one new Sonnet thread. #379 waits for story 24.5 (one approver).

2026-12-26: #378 live. #375 merged (bd47f618), releasing. Epic 25 parts C and D opened as one Sonnet thread (branch claude/readable-receipts-settings-comms). Part B still owes hiring and access.

2026-12-26: 24.5 read and approved (#379 head 90b46c35, migration 0093). #379 and #380 (part B, last: hiring and access) are in one full check together; merge #380, then #379 after looking for waiting requests on the live site (counts only). In the drawer: "permission denied to terminate process" when a test drops its database is Postgres cleaning up; a retry in the test helper would end it.

2026-12-26: hiring manager: "skip the broser test and launch the time off fix." #379 merged as be39ca72 (0093) after all 2,767 vitest tests and both time off specs passed; the other browser specs were still running and were not waited for. They go on for #380 only.

2026-12-26: #379 live (0093 applied). #380 passed all 47 specs and is next. The hiring manager sent two paper checklists (new employee, last day): "help me organize and better plan these two onboarding/offboarding lists and then we weill build them in our portal." Organized as draft epic 26 (tickets/epic-starting-and-leaving), sent back to them as a Word document; waiting for their corrections, then a design thread. Staff names and key labels stay out of the repository.

2026-12-26: #380 live. #381 (Settings, Communications, shared files split) passed 2,767 tests and 36 specs, merged. Receipts split is next, same thread. Noticed there, for the move: the communications tables are not in the lint list that keeps pages behind access; the "Couldn't reach the dashboard" line is written about 20 times; the uuid check is repeated.

2026-12-26: #381 live. #382 (Receipts split) merged as 8debdb2a, releasing. Its first full run was void: a second `git fetch` at the same moment made the script's own fetch fail and it tested HQ's checkout instead (2,688 tests, not 2,767). hq/tools/check.sh (now kept here) stops when it has no copy with the change in it. Always compare the test count with the last run. Next, same thread: the last app files (access index, leaving, today, perf script), then the shared scratch-database helper and the long test files; then the move to components/ and data/.

2026-12-26: #382 live. #383 (access gate, leaving, today, perf script split) compared line by line with main, passed 2,767 tests and 34 specs, merged. Only test files are left over 300 lines (PR 4, same thread).

2026-12-26: #383 live. #384 (scratch-database helper with a retry, six longest test files split) passed 2,767 tests, same names and 10,320 checks as before, merged. The move (epic 25, step 3) is given to the same thread. Until it is merged, open no other build: it touches nearly every import.

2026-12-26: #384 live. #385, the move (src/ to data/, shared files to components/, 667 renames), checked line by line, in full testing with all 104 specs. PR 6 is being prepared behind it: shared pieces still beside one screen (hq/tools/shared.py counts them; roles/ui.tsx is used by 136 files) and the repeats in epic 25.

2026-12-26: #385, the move, passed 2,767 tests and all 104 specs (177 browser tests), merged as 2ada9c98, releasing. `src/` is now `data/`, shared pieces are in `components/`. Older notes and stories still name the old folders. PR 6 is next (shared pieces beside one screen, repeats); after it, builds may open again.

2026-12-26: #385 live. #386 (shared pieces, repeats joined) passed 2,767 tests and all 177 browser tests; wording and log lines compared, same. Merged, releasing. Builds may open again.

2026-12-26: #386 live. #387 (42 long integration tests split) passed 2,767 tests, merged. Next PR, same thread: README and file names from the newcomer read-through, a real person's name in 12 test files made up, then the 16 long browser specs. The same name is out of the planning notes; old commits still have it (rewriting history is not approved).

2026-12-26: #388 (16 long browser specs split) merged; scripts/long-files.json is empty: no file over 300 lines. One small PR is left for epic 25: invented name in the tests, newcomer fixes.

2026-12-26: #389 (newcomer fixes, invented name in the tests) passed 2,767 tests and 44 browser test files; merged, releasing. Epic 25 is done.

2026-12-26: #389 is live. The two readable-code threads and the time off build thread are archived. Next: epic 26 (starting and leaving), waiting for the hiring manager's go-ahead on drawings.

2026-12-27, hiring manager: "Yes, draw offboarding in the Onboarding module". Epic 26 is onboarding and offboarding inside the Onboarding module, no separate checklists. Design thread "Offboarding" on `claude/offboarding`; when the drawings are agreed HQ opens a Sonnet build thread (next migration 0094).

2026-12-29, hiring manager: "we need to change the address for the website so jobs.ccconbell.com goes to the jobs page." It did for visitors; browsers that had used the portal were sent to it on purpose (19.13). Now the bare jobs address is the jobs page for everyone.

2026-12-30: offboarding agreed ("The split is right", "Build it as drawn"). One Sonnet build thread on `claude/offboarding-build`, releases A to D in the epic, migrations 0094 to 0098 given out; next free 0099.

2026-12-30: jobs address (#392) live and checked. #391 (26.1, turn off access in one press) passed 2,769 tests and 5 browser files; merged, releasing. Next from the build thread: release B.

2026-12-30: 26.1 live. #393 (26.2, 26.3; migrations 0094, 0095) passed 2,786 tests and 12 browser files; merged, releasing. The hiring manager must choose who is Office, Tech and Payroll in Settings, Onboarding, Steps. Release C asked to keep "Turn off now" working when the rest of the person's page fails.

2026-12-30: #393 live (0094, 0095). #394 (26.4 to 26.8; migration 0096) merged, releasing: 2,819 main tests and every browser file passed but one. `hand-in` failed once on focus after closing the Finance viewer, then passed 8 of 8 with the change and 8 of 8 on main; no receipts code differs. Cause: `viewer-shell.tsx` gives focus to a row that the refresh then removes. To fix in release D, with two notes: finished offboardings must cost the menu nothing, and "Checklists" becomes "Steps" on phones.

2026-12-30: #394 live (0096). #395 (26.9, 26.10; migrations 0097, 0098) merged, releasing: 2,837 main tests and all 106 browser files passed. Next free migration 0099. Left for epic 26: a small PR (the "Starting and leaving" line on a new hire's page, a browser spec for 26.9 and 26.10, keeping an earlier "no" when an account is untied).

2026-12-30: #395 live (0097, 0098). #396, the last small PR of epic 26, passed 2,838 main tests and eight browser files; merged, releasing. Epic 26 is built. With the hiring manager: who is Office, Tech and Payroll; reading over "Staff starting" and adding its files; retiring the old onboarding template.

2026-12-31, hiring manager, while sending a real design request: "I'm submitting a desing request right now and finding the form isn't all that helpful. For example, i need a canva template for our monthly printed calendar. When asked "what kind fo job is it" none of the jobs fit and the options are way too limited. I just feel like the options on the form arent' clear enough." Cause: the question (`size` in `data/communications/request.ts`) mixes what is wanted with how long it takes, and only sets the dates (`weeksFor`, `TEAM_DAYS`). No choice for a template, anything repeating, or a file staff edit themselves; `FILE_TYPES` in the brief has no Canva either. Story 22.14: a design thread ("Clearer design request form") reworks the design part of the form and shows pictures first; the build is a new Sonnet thread. Also: #396 is live, epic 26 is done.

2026-12-31: 22.14 (clearer design request) agreed by the hiring manager in the design thread: "Build this form". Story `story-clearer-design-request.md`, drawings `ux-design-request-2026-12/`. No migration. Build: Sonnet thread, branch `claude/clearer-design-request`. Points marked (proposed) in the story are accepted by HQ; tell the hiring manager about the ones they will notice. Their monthly calendar template is the first real request on it.

2026-12-31: 22.14 (#397) merged, releasing: 2,852 main tests and 15 browser files passed. No migration (next free still 0099). A small PR follows from the same thread: the form's text boxes grow with what is typed. When live, tell the hiring manager to send their monthly calendar request.

2026-12-31: 22.14 (#397) is live; the hiring manager was told how to send the calendar request. #398 (growing text boxes) passed 2,852 main tests and nine browser files; merged, releasing. Then close the build thread. Waiting on the hiring manager: how the form works for the calendar request.

2026-12-31: #398 is live, 22.14 is finished. New, hiring manager: "I'd love ot be able to use ai to create a design brief for the designers." Story 22.15, designed in the same design thread (now titled "Design requests: the form and an AI brief"); pictures first, then a Sonnet build. It replaces "no AI writing" for the design brief only. Lines to hold: nothing made up, exact words checked by code, a person reads and saves it, no names or staff notes sent, sending attached files is the hiring manager's choice, the existing AI account, nothing logged.

2026-12-31: 22.15 (AI draft of the design brief) agreed by the hiring manager in the design thread: "Build the AI brief"; files, pictures and links are never sent. Story `story-ai-design-brief.md`, drawings `ux-ai-brief-2026-12/`. No migration. Build: Sonnet thread, branch `claude/ai-design-brief`. (proposed) points accepted by HQ. The key is only on the live site, so the instructions are tried with stand-ins before release and with the first real drafts after it.

2026-12-31: 22.15 built, PR #399, read by HQ. Two small fixes asked (the number-word check leaves questions alone; an empty goal is allowed); the full tests run on the head after them. New, 22.16 (design thread): the hiring manager says our design questions "don't necessarily line up wiht what the designer asks for", whose form changes with the kind of design. Needs a screenshot of each choice on that form from the hiring manager; cloud sessions can't reach their browser. Never commit those pictures.

2026-12-31, new direction for 22.16 (hiring manager): rebuild the whole communications request form on another church's form, then "adjust for our context". They will send its content; nobody looks for it or guesses it. Design thread: "Design requests: the form and an AI brief". Lining up with the design team's own questions stays part of it. #399 goes ahead on today's questions. Never name that church or commit its form word for word.

2026-12-31: the other church's form arrived (a written map) and went to the design thread in full; 22.16 has started there. Its base: pick a type from a table with time frames, then only that type's questions. Open for the hiring manager: printing, website changes and event meetings as types (left out before), billing numbers, lead times.

2026-12-31, hiring manager on 22.16: "We do printin, keep it simple like they do. Not billing account numbers. Don't worry so much about time frames, jsut on requests". Printing is in (replaces "no print jobs"), simple; no billing numbers; focus on what requests ask, not lead times. Still open: website changes and event meetings as types.

2026-12-31: #399 (AI brief) merged as 707039ad, releasing. 22.16: the hiring manager wants to try the new form before it is built ("I'd like to test the from before we move forward"); the design thread makes a clickable page that sends nothing. No build until they have tried it and said yes.

2026-12-31: #399 (22.15, AI brief) is live. Not yet tried against the real AI; ask the hiring manager how the first drafts read, and check cost and `ai_failed` counts after a few.

2026-12-31: 22.16 agreed after trying the page: "Looks good, build it". Website change and Big event stay in. Story `story-pick-a-kind-first.md`, reference page `ux-request-form-2026-12/try-it.html`. Migration 0099 is given to it (the later drop of `time_off_settings.backup_id` takes the one after). Build: Sonnet thread, branch `claude/request-kinds`. HQ accepts the (proposed) points.

2026-12-31: 22.16 (new request form, #400) merged as 3dc71b44, migration 0099; next free is 0100. Release running. A new request with only its kind picked no longer asks on leaving.

2026-12-31: 22.16 is live, 0099 applied. Build thread archived. Waiting for the hiring manager to send the monthly calendar request on it, and then to try the AI brief.

2026-12-31, hiring manager: "i've had several candidates tun in docx resumes but i can't see them in the portal, i have to download them". 6 of 23 stored candidate files are docx, none doc/odt. Story story-word-resumes.md (candidate profiles epic), build on claude/word-resumes, no migration.

2026-12-31: Word resumes (#402) and the candidate profile link (#401, not started by HQ; hiring manager: "Check & launch #401") are merged. #401 was merged at 20:24 UTC before HQ's review; its journal time was earlier than 0099's, so its release failed at the tests and nothing went live. #403 fixes it (c17c6de1). Migration 0100 is `role_profile_file`; next free is 0101 (later: drop time_off_settings.backup_id). Watch: the run for 7dbdfe95 fails for the same reason, which is expected.

2026-12-31: Word resumes (#402) and the candidate profile link (#401, #403, #404) are live, 0100 applied. #403 was merged on related tests only and stopped at staff-access; the full suite then ran before #404. Lesson: always the full main tests before a merge, also for a small fix. A new route needs a line in tests/integration/staff-access-routes.ts. Not done: Word files on share-link reviewers' pages; Safari and a real phone not tried.

2027-01-01, hiring manager: "We need the ability to ask for links to videos for certain roles..." and "This would be part of the application process." Story story-video-links-on-the-application.md (application epic, id 7), build on claude/application-videos, no migration. The after-applying "Intro video" step stays.

2027-01-01: #405 (video links) merged as aa56c4ac. Hiring manager: "Show videos to reviewers": HQ added a Videos card to the review link page (links and the question only), no migration.

2027-01-01: #406 (videos on review links) is live. HQ note: a new picture made by a browser spec is lost in the test lanes; touch the file in the worktree first.

2027-01-02, hiring manager: "I need a way to decline someone and not send an email to them." Story story-decline-without-a-message.md (epic-ux-overhaul), build on claude/decline-no-message, migration 0101 given to it (the time off backup_id drop moves to 0102).

2027-01-02: whole-app audit done (report in chat, 15 numbered findings, 1 to 7 first). The hiring manager: "Fix 2 to 9". Builds: `claude/applicant-link-fixes` (2, 3, 8), `claude/receipts-save-fixes` (4, 5, 9). 6 and 7 (email) wait for `claude/decline-no-message`, which changes the same files. No migration expected. Not chosen: 10 to 15 (cleanup, build tools). Finding 1 is the hiring manager's own: the weekly database snapshot, `docs/runbooks/restore-test.md`. New build briefs carry "smallest complete change" rules. Findings not fixed yet are never written in this repository.

2027-01-02: #407 (design brief size) and #408 (decline without a message, migration 0101) merged. #409 (`claude/applicant-link-fixes`: audit 2, 3, 8) reviewed, full tests running. `claude/failed-email-fixes` started for audit 6 and 7, and for messages to a corrected address; 0102 is reserved for it if it needs one, so dropping `time_off_settings.backup_id` becomes the next free number after it. Closing a role does not offer "Don't send anything"; those people can be settled on the decision messages page.

2027-01-02: decline without a message is live (0101 applied). #409 (audit 2, 3, 8) and #410 (audit 4, 5, 9) passed the full suites and are merged, releasing in that order. 0102 is given to `claude/failed-email-fixes` (audit 6, 7).

2027-01-02: #409 and #410 are live. #411 (audit 6, 7, and no message to an address since corrected; 0102) passed the full suites and is merged as ae4faf4f, releasing. Home, Today and the menu each send one more statement; read the live page times after a few workdays. Audit 10 to 15 are not chosen. Next free migration: 0103.
