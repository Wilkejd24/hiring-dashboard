# Story 19.7: Settings that are easy to find

Hiring manager, 2026-12-24: "We will need to rethink the settings page ux to make it easier to navigate and use."

Status: approved 2026-12-24 ("Yes, do that"). Drawings in `ux-portal-2026-12/`: `proposed-settings-1.jpg` and `proposed-settings-2.jpg`. Counts in them are made up.

## The Settings page
- `/settings` is a page, not a redirect. It lists every setting the person may open, grouped: People and portal, Hiring, Onboarding, Receipts, Communications. Each group's heading is in its module's color with its icon; two columns on a laptop, one on a phone. A group with nothing to open is not drawn. Someone with no settings is refused as today, and the refusal is logged.
- Each row: name, one plain line where the name is not enough, what is set now, and a chevron. "Not set" is in the warning color. Values come from cheap reads made together, only for rows the person may see; a value that cannot be read is left out, never an error page.
- Rows: People and portal: People (`/settings/users`, how many people), Home page, Access log. Hiring: Message templates (active), Interview templates (how many), Calendar (Connected or Not connected), Job listings page (`/settings/website`), Records and holds. Onboarding: Checklists, Good to know. Receipts: Who can use it, Accounts, Mileage rate (today's), Church address (Set or Not set, never the address), Move from the old app. Communications: Who can use it, Places, Design site (Set or Not set). Check each line against what the page really does and correct the words if they are wrong.
- "Find a setting" filters rows as you type, by name, line and common other words (users, staff, invite, email, miles, budget, website, passwords is not one). Enter opens the only match. Nothing found: "No setting called ...".

## Inside a setting
- The strip of 11 tabs goes away. A module's settings pages belong to their module: `sectionOf` gives Hiring, Onboarding, Receipts or Communications for them, so the menu, color and phone bar are the module's. `/settings`, People, Home page and Access log are Settings.
- The module's menu gets a last entry, "Hiring settings", "Receipts settings" or "Communications settings", for people who may open one of them. Onboarding's menu already has Checklists and Good to know: they are now marked as the open page and it gets no extra entry.
- Every settings page starts with "‹ All settings" and a title. Pages of one module show a short list of that module's settings beside the content on a laptop, and above it as a picker or wrapped links on a phone. Receipts and Communications, one long page each today, become one page per setting; Hiring's pages join its list.
- Old addresses keep working: `/settings/receipts`, `/settings/communications` open the first of their settings, every current `/settings/...` address, email link, Google's calendar return address and Home's rate reminder still land on the right thing. Do not change the calendar connect and callback routes.
- Wording: "Open to" is "Who can use it"; its choices are Nobody, Admins, Everyone, each with a line. "Users" is "People".

## Kept
Who may open and change what, the audit events, the save behavior and every existing setting. Permissions stay on each page and action; the list only hides. No migration.

## Not in this story
The filled menu and top bar, the gear on phones and the phone bars (19.6, built at the same time by another builder).
