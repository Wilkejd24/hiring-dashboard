# Story 19.13: The staff portal at staff.ccconbell.com

Hiring manager, 2026-12-24: "we also need to change the adress of the website to staff.ccconbell.com".

## What there is
Everything, staff pages and public job pages, is served at jobs.ccconbell.com: a Cloudflare Pages project passes each request to the Worker. One setting, `BETTER_AUTH_URL`, decides every link and check. README, "Changing the public address", tells how the last move was done.

## Requirements
1. **Two addresses, one app.** Staff use staff.ccconbell.com. Job listings, applying, applicants' own pages, committee and new hire links stay on jobs.ccconbell.com: published ads and sent emails point there.
2. A new setting `STAFF_URL`. While it is unset, everything works exactly as today, so the code can go live first and the switch is one setting. Rollback is removing it.
3. Once set: staff sign-in links, every email and link meant for staff, mentions and alerts, and the Google calendar return address use `STAFF_URL`. Everything for applicants, committees, new hires, the public, the sitemap, the feed and the embed keeps `BETTER_AUTH_URL`. List every use of the address and say which side it is on; when unsure, ask HQ.
4. A staff page asked for on jobs.ccconbell.com goes to the same page on staff.ccconbell.com (302, so it can be undone), so bookmarks, home screen icons and links in old emails keep working. A sign-in link sent before the switch still works. A public page asked for on the staff address goes to the jobs address. `/` on the jobs address must be right for a visitor as well as for staff.
5. Sign-in, cookies, same-origin checks, the bot check and file links are safe on both hosts: a list of exactly these hosts, never whatever host a request names. A cookie belongs to one host; it is not shared across ccconbell.com. Staff sign in once more after the switch: say so to HQ, for the announcement.
6. Webhooks, scheduled jobs and the workers.dev redirect keep working.
7. The walkthrough's "put the portal on your phone" page shows the staff address.
8. README's address section gets the new steps in order, with the rollback.

## Order of the switch
Hiring manager: add staff.ccconbell.com to the Pages project's custom domains, then one CNAME record at Hover, `staff` to the Pages project. HQ: check it serves HTTPS. Hiring manager: add the new Google return address, keeping the old. HQ: set `STAFF_URL`, test, tell staff.

## Limits
DNS stays at Hover. Nothing is bought. No migration. Builders touch no settings.

## Done when
Tests cover each host with the setting on and off: page, redirect, sign-in, form post, refused host. A browser run signs in on a second local host and opens a job page on the first.
