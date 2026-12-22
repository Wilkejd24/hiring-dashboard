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
- A writer since taken off a limited role gets no copy.
- Off until the receiving settings are in place; until then replies go where they did before.

**Story 4: bulk actions.** To be filled in by its owner.

**Story 5: interview scorecards.** To be filled in by its owner.

**Story 6: interview templates.** To be filled in by its owner.

**Story 7: comment replies and @mentions.** To be filled in by its owner.

**Story 8: move to another role, and a keep-in-mind list.** To be filled in by its owner.

**Story 9: send later and attachments.**

- A message can be set for a quarter hour between 7:00 and 21:45 church time, up to 60 days ahead. Cancel, change the time or send now until it goes.
- It is held, not sent, if it no longer makes sense: the candidate archived, the decision or outcome changed, already told, the address changed, or a file removed.
- Up to 5 files and 15 MB, from the candidate's documents or the company files.

**Story 10: simple reports.** To be filled in by its owner.
