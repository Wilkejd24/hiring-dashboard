# Hiring (ATS) comparison: BambooHR and our hiring dashboard

Part of [research-bamboohr-structure.md](research-bamboohr-structure.md). The bracketed numbers in this file point to that report's Sources table.

**How this was built:**

- **BambooHR side:** only its public help centre, signed out, on 2026-12-15. Detail behind sign-in is marked "not public".
- **Our side:** the PRD, the epic files under `_bmad-output/initiative-hiring-dashboard/tickets/`, the UX review, and a light look at the code folders (`src/comms/fill-ins.ts`, `src/hiring/*`).

**Verdict key:**

- **Same:** both do it.
- **Ours better:** we do it, or do it more fittingly for a church.
- **Gap, borrow:** they have it, we lack it, and it is worth taking (see the candidate stories below).
- **Gap, later:** worth having one day; no action now.
- **Skip:** irrelevant, or wrong for a church.

## Feature by feature

| Area | BambooHR (public help centre) | Our hiring dashboard | Verdict |
|---|---|---|---|
| **Job / role record** | Job opening with title, status, Hiring Lead, department, type, location, compensation, description and internal code [13] | Role with ministerial and works-with-minors flags, steps and stages (E02, E04) | Same. Our flags are church-specific. |
| **Role statuses** | Draft, Open, On Hold, Filled, Canceled; any order; closing is manual [13] | Draft, Open, On Hold, Filled, Closed; closing decides every open application and starts the retention clock (PRD, E06) | Ours better: closing a role *means* something. |
| **Role setup flow** | Four-step wizard [13] | Setup tab with cards; stepped setup is decided (UX D8, story 21) | Same, once story 21 ships. |
| **Pipeline** | Company-wide status list; each job picks up to 15 extra steps between fixed New and Hired; active and inactive groups [13][34] | Default stages per role; add, remove, rename, reorder; outcomes Hired, Declined, Withdrew (PRD) | Same. Their "not hired because…" grouping matches our decline reasons. |
| **Application questions** | Standard checkboxes, custom questions, yes/no questions that **auto-disqualify**, optional EEO block [13] | Public form, assessment fields (Enneagram, DISC, Working Genius, StrengthsFinder), questionnaire step, intro-video link (E04) | Ours better for a church. Auto-disqualify: **skip** (PRD "never automated screening"). |
| **Candidate identity** | One candidate per email address; one profile per job; moving between jobs freezes the old profile, with a reason [15][16] | Applicant matched by email across roles; one application per role; moves exist (`src/hiring/moves.ts`) | Same. |
| **Profile layout** | Tabs: Notes (comments, history), Emails, Interviews, Offer [19][27][28] | Three sections and one timeline (Epic 7, stories 9 and 13) | Same, once Epic 7 lands. |
| **Rating** | Stars; list sortable by rating [19][38] | One general rating as a label; never orders or filters work (PRD "never"; UX §12.3) | Ours, by design. |
| **Notes / comments** | Threaded internal comments with attachments; comment prompt after a status or rating change; only "edited" marks [19] | Notes by the hiring manager and Chad; interviewer notes (Epic 7 story 16) | Gap, borrow: the comment prompt on change (QW-3). |
| **History** | Timeline of status, rating, offer, hire and move events; status shows who changed it [19][39] | History and access log (E01, E02); one activity timeline (Epic 7) | Gap, borrow: show "who and when" beside the stage (QW-2). |
| **"New" marker** | Dot on candidates nobody has viewed; new count per opening [38] | Needs-you home (Epic 7) | Gap, borrow (QW-1). |
| **Committee review** | Not described. Reviewers would be collaborators or non-employee users with accounts [20] | Candidate writeup (AI-assisted draft), private no-login share link, committee feedback (E03) | **Ours better.** Nothing equivalent is public. |
| **Votes** | Not described | Committee vote and consistory vote, append-only (E03) | **Ours better.** |
| **Email templates** | Templates with placeholders; 7 built in, including several rejection variants [24][25] | Editable templates with fill-ins (E05, `src/comms/fill-ins.ts`) | Same. |
| **Stage-triggered email** | Up to 20 rules per job; delays of 0 (10-minute cancel window), 12, 24 or 48 hours [13] | Sent by hand from the profile; decision messages at close (E05) | Gap: borrow a *suggestion* (QW-5) and an undo window (QW-4); auto-send is a decision. |
| **Scheduled send** | Three daily slots; scheduled list per job [22] | None | Gap, later. |
| **Delivery status** | On its way, delivered, opened, failed (bounced, unsubscribed, dropped) [22] | Queued, Sent, Failed (PRD nouns) | Gap, borrow: bounce detail (QW-6). |
| **Reply handling** | Unique reply address per candidate; replies land on the profile [23] | Reply-To is the sender's own address (E05 D2) | A decision: different by choice. |
| **Nobody left hanging** | Not described | Flag after 14 days without contact (E05, INV-5) | **Ours better.** |
| **Acknowledgment** | Automatic confirmation email (editable, cannot be deleted) [25][40] | Automatic acknowledgment (E04) | Same. |
| **Offer letter** | Templates, placeholders, e-signature, view count, audit certificate, Offer Signed status [26][27] | None (PRD "Later, if volume grows") | Gap, later (decision 3). |
| **Interview scheduling** | Self-scheduling link through Google or Zoom calendars [28] | None (PRD "Later") | Gap, later. |
| **Background checks** | Partner integration; FAQ only [29] | Works-with-minors checklist; status Not started, Submitted, Cleared, Not cleared; **gates Hired** (E06) | **Ours better** for a church. |
| **Hire step** | Hire opens Add Employee pre-filled; "close this opening" checkbox; disabled for existing employees [18] | Hired outcome; minors gate (E06) | Gap, borrow: a cleaner Hired step (QW-7). |
| **Careers page / embed** | Careers site, embed code, source-tagged links, social posting [30][31] | Public application form linked from the church website (PRD seams) | Same in effect; skip source tags. |
| **Job boards** | Indeed, ZipRecruiter, LinkedIn and others, with per-board metrics [32] | None (PRD "Later") | Skip at our volume. |
| **Talent pools** | Named pools of candidates [36] | Applicant kept across roles by email | Skip. |
| **Bulk actions** | Select all, then update status, move or delete [37] | Decision messages in bulk at close (E05) | Skip beyond what exists. |
| **Reports** | Sources, Funnel (days per stage, drop-off), EEO by race, gender and veteran status [33][34][35] | Export of a candidate or the whole system (E06) | Skip for now. EEO duties are a lawyer question. |
| **Search** | Keyword search (package table) [9] | Search, including document text (E02, E06) | Same. |
| **Mobile** | Separate hiring app [38][39] | Phone-first web (Epic 7) | Same goal by a cheaper route. |
| **Permissions** | Access levels plus a per-job Hiring Lead and collaborators; shared users see resumes only by default [3][20] | Admin, hiring manager, interviewer; share link for reviewers; per-role access is PRD "Later" (E01) | Gap, later. BambooHR's per-job grant is the model to copy when it comes. |
| **Access log** | An "audit trail" appears in every package [9]; no detail is public | Every view and change recorded (INV-9) | Same or better. |
| **Retention, purge, legal hold** | Not described publicly | Retention clock, daily purge, legal hold (E06) | **Ours better** (not public on their side). |
| **Export / data ownership** | Export per job [14] | Full export with documents at any time (INV-7, E06) | **Ours better.** |
| **Import of hires under way** | Not described | Import wizard (E02) | Ours. |
| **AI** | Separate AI features (beta) [1] | AI-drafted writeup only; no ranking (PRD "never") | Ours, by design. |

## Candidate stories

Rough sizes: **S** is about a day; **M** is two to four days. None needs a new table except QW-1, which may need a small "seen" table. These are candidates only: Sofia (PO) would write them as tickets. No UI copy below names any vendor.

### QW-1: Not yet opened (S)

- **Story:** As the hiring manager, I see which candidates no one on staff has opened yet, so new applicants don't sit unseen.
- **Acceptance:**
  - Candidates nobody has opened show a small "New" marker on the role's list.
  - The role row on the home page shows "2 new".
  - Opening the profile clears the marker for everyone.
- **Note:** fits the Needs-you rules. Decide whether "seen" is shared (simplest) or per person.

### QW-2: Who moved them (S)

- **Story:** As anyone on staff, I see who last moved the candidate and when, so I don't have to dig through the timeline.
- **Acceptance:** the stage label on the profile header reads, for example, "Committee review · moved by {staff name}, 3 days ago".

### QW-3: Say why at the moment of change (S)

- **Story:** As the hiring manager or an interviewer, when I change a stage or rating, I can add a one-line note that goes to the timeline.
- **Acceptance:**
  - The note is optional and never required for a forward move (consistent with Epic 7's "Forward moves without a typed reason").
  - The note appears on the timeline attached to the move.

### QW-4: Undo window on decision messages (M)

- **Story:** As the hiring manager, after I send a decline or decision message, I have a few minutes to cancel it.
- **Acceptance:**
  - The message is queued with "Sending in 5:00 · Cancel".
  - Cancel removes it from the queue and records "cancelled".
  - After the window it sends as today.
  - The 14-day hanging check counts only messages actually sent.
- **Note:** the window length is a setting.

### QW-5: Suggest the message for the stage (M)

- **Story:** As the hiring manager, when I move a candidate to a stage that usually needs a message (an interview invitation, for example), the send dialog opens with that template filled in.
- **Acceptance:**
  - Each stage can name a suggested template in role setup.
  - Nothing sends without a click.
  - "Not now" dismisses the suggestion.

### QW-6: Delivery detail (M)

- **Story:** As the hiring manager, I see whether a message was delivered or bounced, so a bad email address doesn't leave a candidate unacknowledged.
- **Acceptance:**
  - Messages show Delivered or "Bounced: check the address" from the email service's delivery events.
  - A bounce adds a Needs-you item.

### QW-7: A clean Hired step (S–M)

- **Story:** As the hiring manager, marking someone Hired asks for their start date, offers to close the role, and shows what happens next.
- **Acceptance:**
  - The step is blocked until the minors background check is Cleared, where the role requires it (unchanged).
  - It asks for the start date.
  - It offers "Close this role", ticked by default; leave it unticked to keep hiring.
  - It warns if this person already appears as hired staff for another role.
  - If onboarding exists, it offers "Start onboarding".
- **Note:** this is the seam for the onboarding initiative. The start date is the anchor every onboarding due date counts from.

### QW-8: Role summary beside the apply form (S)

Already listed in UX review §12.4 as a follow-up to story 17.
