---
type: epic
title: "Hiring parity: ten things hiring tools do that we don't yet"
parent: initiative-hiring-dashboard
covers: [CAP-1, CAP-2, CAP-7, CAP-10, CAP-14]
okrs: [OKR-1, OKR-2]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9, INV-10]
sources: [_bmad-output/research-bamboohr-structure/ats-comparison.md]
after: [epic-scheduling-v2]
refined: false
risk: high
---

# Hiring parity

## Why

The hiring manager approved ten items found by comparing this app with commercial hiring tools (2026-12-22: "Build all ten"). Borrow the behaviour, never a vendor's branding or wording.

## Stories

One PR each; see `tickets/tickets.toml`. Each story's owner fills in its requirements and decisions below.

**Story 1: new applicant alerts**

- An online application emails the role's hiring lead and the team members who turned alerts on; failing that the hiring managers, then admins.
- Name and profile link only. Each person can turn alerts off. A failed alert never fails or delays the application.

**Story 2: hiring lead and team per role**

- A role has one hiring lead and any number of team members, all existing staff, set in role setup and shown on the role page.
- Everyone still sees every role unless a role is limited (off by default) to its lead, team and admins, enforced on the server for every path. App roles still decide what a person can do.

**Story 3: candidate replies on the profile.**

- A candidate's email reply appears in their profile's activity as plain text. Files that pass the upload checks become documents on the application; others are named as not kept.
- Each candidate and sender pair has a private, random reply address. Mail is matched by that address only, never by From. A different From address is pointed out.
- **Rule (hiring manager, verbatim): "The candidate shoudl not get copies of their replies."** The copy of a reply goes only to the staff member who sent the original message (for automatic emails, the hiring mailbox), never to the candidate, by To, CC, BCC or Reply-To loop. If that staff address is the candidate's own, no copy is sent and the reply only shows on the profile. No "we got your reply" email is sent.
- The staff copy leads with "Reply in the dashboard". Replying from their own email goes straight to the candidate and isn't saved.
- "New reply" shows on Needs you until the profile's Activity tab is opened. Automatic answers don't raise it. A held send-later message shows "Message held" until cancelled, rescheduled or sent.
- A reply does not reset the 14-day no-contact flag: that measures when the church last contacted the candidate.
- Interview emails keep the scheduler's address as Reply-To.
- Unmatched mail to jobs@, an unknown reply address or an archived candidate's is forwarded to the hiring mailbox (nothing written about them); other addresses are dropped and counted. Limits a day: 20 forwards (beyond that Needs you says so), 30 stored replies and 10 copies per application.
- Someone who can no longer see the role gets no copy and no Needs-you item: the hiring lead gets the copy, or else an admin. On a limited role the shared mailbox never does.
- Off until the receiving settings are in place; until then replies go where they did before.

**Story 4: bulk actions** (PR #213)

- The selection bar gets Move to stage, Send message and Decline. Each runs once per candidate through the profile's own function, so permissions, rules, history and audit are unchanged, and the result names who was done and who wasn't, and why.
- Send and Decline ask first, with the count and names. Send picks a template and previews it for one person; each person gets their own message with the usual undo window; no email address means skipped and said so.
- Decline sends nothing; afterwards it offers the decision-message flow. On a phone the bar is one Actions button.

**Story 5: interview scorecards**

- A short list of things to rate (up to 8), set on the role (Setup → Details) or on an interview template, whose list wins. No list means no scorecard.
- After a booked interview's end time, each interviewer on it rates each thing (Weak, Fair, Good, Excellent, or not rated), gives an overall recommendation (Strong yes, Yes, Not sure, No) and optional comments. They can change their own later.
- An interviewer sees others' scorecards only after submitting their own. Hiring managers and admins see all. Staff not on the interview see nothing.
- The profile's interview card shows how many are in, the tally of recommendations and each scorecard.
- "Scorecards to fill in" on Needs you (and on Roles for interviewers) lists the viewer's own, for 60 days, while the application is still open.
- The first scorecard fixes the interview's list. Scorecards are never in emails, candidate pages or share links, are not copied by "Add to another role", and are covered by permanent delete, the purge and the candidate export.

**Story 6: interview templates**

- Settings → Interviews (hiring managers and admins): save a named setup with type (phone, video, in person), length (30, 60, 90), interviewers, the address, number or video link, and notes for interviewers. Edit and delete. Names are unique.
- Schedule interview gets "Start from a template" when any exist. It fills the form, and everything stays editable. A blank place falls back to the usual default (church address, the candidate's phone, Google Meet). Deactivated interviewers are left out.
- "Notes for interviewers" is a field on every interview, shown on the profile's interview card. It is staff-only: never in candidate or interviewer emails, calendar events, the candidate's page or share links. Changing only this note emails nobody.
- Templates hold no candidate data. They are in the full system export; an interview's note is in the candidate export.
- Deleting or editing a template changes no interview already scheduled.

**Story 7: comment replies and @mentions**

- A note can be answered. Replies sit under it, one level deep, with author and time. Anyone who can write notes on the candidate can reply. As with notes, only the author edits, and nothing is deleted.
- Typing "@" in a note or reply offers the active staff who may see the role (never oneself). The server refuses anyone else. Someone invited to interview one candidate in a limited role is not offered.
- A mentioned person gets one email with who, the candidate, the role and a link; never the note's text. Editing notifies only newly added names. A failed send never fails the save. Each person can turn these emails off on /alerts.
- Unopened mentions show in a "Mentions" card on Needs you, and on Roles for interviewers. Opening the candidate's profile clears them (recorded after the page loads, not by the link itself).
- A reply does not count as the replier's own note in "Notes to write".
- Replies and mentions are staff-only and are covered by permanent delete, the purge and the candidate export. "Add to another role" copies replies with their notes and notifies nobody.

**Story 8: move to another role, and a keep-in-mind list**

- "Add to another role" (profile ⋯ More and the list): an Open or On hold role and a reason; tick résumé and files, application answers (with phone and address), notes. It creates a new application in the first stage of that role. Ratings, votes, committee feedback, the writeup, messages, interviews and onboarding stay behind.
- The original is left alone unless "Also end this application" is ticked, which records Withdrew with the reason and sends nothing. A role the person is already in can't be chosen and is linked instead.
- Copied files are separate copies, so deleting one application never takes the other's file. Copied notes keep their author and date. The source is carried over.
- "Keep in mind": a mark on the person with an optional note (300 characters), one list at /keep-in-mind (linked under Roles) with search in the browser. Hiring managers and admins only; archived people are hidden.
- A mark never changes retention. The list shows each record's deletion date, or why there is none yet. Purge and permanent delete remove the mark; a candidate's export includes it.
- Limited roles (story 2): someone off the team isn't offered or shown that role, and can't add to it. A limited role isn't named in history ("From another role", "Added to another role"), and the list gives no reason for a missing date that lies in a hidden role.

**Story 9: send later and attachments.**

- A message can be set for a quarter hour between 7:00 and 21:45 church time, up to 60 days ahead. Cancel, change the time or send now until it goes.
- It is held, not sent, if it no longer makes sense: the candidate archived, the decision or outcome changed, already told, the address changed, or a file removed.
- Up to 5 files and 15 MB, from the candidate's documents or the company files.

**Story 10: simple reports**

- One page, /reports (linked from Roles), for hiring managers and admins; filters by role and date range. Counts only, no candidate names; a small bar on two columns.
- Time to fill: days from a role first opening to Filled. Sources: candidates, how many had an interview booked here, how many were hired. Stages: how many reached each, average days of finished stays, and how many are there now.
- The date range picks candidates by the day added and filled roles by the day filled. Across roles, stages with the same name are one row.
- The page says the oldest record on file and that deleted candidates drop out while hired people stay. Archived candidates aren't counted; a limited role (story 2) counts only for its team and admins.
