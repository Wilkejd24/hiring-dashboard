---
type: epic
title: "Portal home"
parent: initiative-hiring-dashboard
covers: [CAP-15]
okrs: []
invariants: [INV-1, INV-9, INV-12]
sources: [../../ux-portal-2026-12, ../../hq/HANDOVER.md]
after: [epic-today]
refined: true
risk: high
---

# Portal home

## Why

The hiring manager on 2026-12-23: "I imagine the app becoming a full on dashboard where you can jump between modules depending on what you have access to". Approved the same day: build the small portal home, with Receipts linked. Today every account can see candidates, so all other staff can only be invited once that is closed.

## Stories

One PR each, in this order; see `tickets/tickets.toml`.

1. **Staff access level.** Nothing of hiring, checked on the server. First, because no one new can be invited before it.
2. **Home and modules.** As the pictures approved on 2026-12-23: `ux-portal-2026-12/home-hiring.jpg`, `home-staff.jpg`, `home-staff-phone.jpg`.
3. **Links, resources and news.** Kept by an admin in Settings. The Receipts tile is one of them.
4. **Sign in with Google.** Needs settings only a person can make.

## Rules

- Only `src/identity/permissions.ts` decides who may do what. Modules are shown from permissions, never from role names.
- A module that is not built is not shown.
- Links go to the tools staff already use. We build our own only where nothing works well.
- Accounts stay invite-only. A Google sign-in must match an existing active user.
- Web addresses of church tools are entered in the app, not written in this public repository.
- No paid services.

## What staff use today (2026-12-23)

The church website has a staff page. Story 3 replaces it, so Home starts with the same six things: Communications request (a monday.com form), staff passwords, expense accounts, promotion guide, communication policies, brand resources. Receipts joins them. The passwords document stays where it is, linked, with its own access.

A "Communications request" button opens the monday.com form until our own requests exist (a later epic). It replaces the "I need something" button: today there is only one kind of request to send.

## Not decided

- An address such as staff.<church domain>. It needs one DNS record made by a person.
- Who keeps the links and news. Admins, until someone is named.
- How facilities, IT and purchase requests arrive today.

## Done when

A staff member with no part in hiring signs in, finds the tools they need, and cannot reach a role, a candidate or a count of either.
