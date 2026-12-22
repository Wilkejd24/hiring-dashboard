# Story 16.1: New applicant alerts

## What

When someone applies online, staff get one email naming the role and the applicant, with a link to the profile. No contact details, answers or files.

## Who gets it

- The role's hiring lead, plus team members who turned alerts on for that role.
- With no active lead: the active hiring managers; if none may see the role, the active admins.
- Never someone who can't see a limited role.

## Defaults chosen (change if wanted)

- **Email alerts** in the header menu (`/alerts`) holds the one switch for everything and the per-role boxes for team members. The lead has no per-role box.
- Turning alerts off never moves them to someone else: if every hiring manager turned them off, nobody is emailed.
- Team members are included whether or not there is a lead.
- Sent after the applicant's answer. A failed send is logged and counted in the `applicant_alert.sent` event, and is not retried; Needs you still shows the applicant.
- A repeat submission, a manual add and an import send nothing. An existing person applying to another role does.
