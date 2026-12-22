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

**Story 3: candidate replies on the profile.** To be filled in by its owner.

**Story 4: bulk actions.** To be filled in by its owner.

**Story 5: interview scorecards.** To be filled in by its owner.

**Story 6: interview templates.** To be filled in by its owner.

**Story 7: comment replies and @mentions.** To be filled in by its owner.

**Story 8: move to another role, and a keep-in-mind list.** To be filled in by its owner.

**Story 9: send later and attachments.** To be filled in by its owner.

**Story 10: simple reports**

- One page, /reports (linked from Roles), for hiring managers and admins; filters by role and date range. Counts only, no candidate names; a small bar on two columns.
- Time to fill: days from a role first opening to Filled. Sources: candidates, how many had an interview booked here, how many were hired. Stages: how many reached each, average days of finished stays, and how many are there now.
- The date range picks candidates by the day added and filled roles by the day filled. Across roles, stages with the same name are one row.
- The page says the oldest record on file and that deleted candidates drop out while hired people stay. Archived candidates aren't counted; a limited role (story 2) counts only for its team and admins.
