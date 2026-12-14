---
title: 'Readable type in the staff app'
type: refactor
ticket: '6'
created: '2026-12-14'
status: done
baseline_revision: 'c0fad1afc3fb400fb7fa32b3dc63027105aa4581'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/brand/DESIGN.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/typography-options.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10

**Problem:** Staff find the thin, widely spaced Roboto Mono capitals and the Instrument Serif titles hard to read in Safari. The hiring manager chose option A, sans only, in DESIGN.md "App typography (staff app)".

**Approach:** Replace the base type rules in `app/globals.css` with the DESIGN.md CSS block, drop the brand font faces and files, and swap every `font-mono`/`uppercase`/`tracking-*`/`italic` utility and every sub-12px size in `app/` and the sign-in email for the sans, sentence case, tabular-nums and semibold small text. A new e2e spec proves the rules page by page.

## Boundaries & Constraints

**Always:** Page structure, copy, colours, focus outline, badge colours and every `data-testid` stay as they are. h1 stays sans 900 uppercase `-0.01em`. Text under 14px is weight 600 or more (REQ-07 wins over the "Timestamps … Regular" row in DESIGN.md's Roles table). No sub-12px text.

**Decision (2026-12-14):** The hiring manager approved this plan through BMad HQ, including semibold for 12px timestamps and counts (REQ-07 over the DESIGN.md Roles table row).

**Never:** No change to the church brand table in DESIGN.md or `docs/brand/fonts/`. No restyle of `epic-2-screens.html`. No database, migration or Cloudflare change. No new type choices beyond DESIGN.md "App typography" and option A. No layout or copy changes except the access-log outcome word (REQ-10).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-01, REQ-02 | Every staff page | Roles, a role, a profile, a dialog, Users, Access log, Sign-in | Every visible text element's computed `font-family` starts with the system stack; no request for a font file | No error expected |
| REQ-03, REQ-08 | Same pages | Any element | Only h1 has `text-transform: uppercase`; no `letter-spacing` above 0.01em | No error expected |
| REQ-04 | Any page | h1 | weight 900, uppercase | No error expected |
| REQ-05 | Profile history | Declined-then-reopened entry | Reason `font-style: normal` with a left border | No error expected |
| REQ-06, REQ-07 | Same pages | Any visible text | `font-size` ≥ 12px; under 14px → weight ≥ 600 | No error expected |
| REQ-09 | Role list, candidate list | Count and date cells | `font-variant-numeric: tabular-nums` | No error expected |
| REQ-10 | Access log | One allowed, one refused entry | Badges read "Allowed" and "Refused" | No error expected |
| REQ-01 | Sign-in email HTML | Rendered template | Header line uses the sans stack, 13px 600 Espresso, no uppercase or letter spacing | No error expected |

</frozen-after-approval>

## Code Map

- `app/globals.css` -- 4 `@font-face` rules, `--font-serif`/`--font-mono` in `:root` and `@theme inline`, base h2/h3/h4/.eyebrow rules to replace. Keep h1, body, focus rules.
- `public/fonts/*.ttf` -- the 4 served font files; delete (brand copies stay in `docs/brand/fonts/`).
- Table headers: `app/(staff)/page.tsx:100`, `app/(staff)/roles/[roleId]/page.tsx:171`, `app/(staff)/users/page.tsx:36`, `app/(staff)/access-log/page.tsx:86`.
- Badges: `app/(staff)/roles/badges.tsx:14` `BASE` and `:80` version tag (`text-[10px]`), `app/(staff)/users/fields.tsx:42`, `app/(staff)/access-log/page.tsx:112` (shows raw `e.outcome`), `app/(staff)/roles/[roleId]/setup/stage-editor.tsx:153`.
- Inline labels: `rating-control.tsx:28,58`, `applications/[applicationId]/page.tsx:123,136`, `move-menu.tsx:100`.
- Header role tag: `app/(staff)/layout.tsx:49` (`data-testid="app-role"`).
- Mono numbers/IDs: `app/(staff)/page.tsx:128,137`; `roles/[roleId]/page.tsx:153,214,220`; `stage-editor.tsx:164`; `history-card.tsx:62`; `access-log/page.tsx:63,107,135,143,147`.
- Italic: `history-card.tsx:72` `<q … italic>`.
- Small regular text (REQ-07): `notes-card.tsx:148`, `rating-control.tsx:87`, `documents-card.tsx:247`, `move-menu.tsx:170`, `access-log/page.tsx:123`, stage chips `roles/[roleId]/page.tsx:147`.
- h2 `text-2xl` in 7 places incl. shared dialog `app/(staff)/roles/ui.tsx:86`; no class change unless it looks wrong.
- `src/identity/email-templates.ts:19` -- header `<p>` style.
- `tests/e2e/sign-in.spec.ts:108` -- requests `/fonts/RobotoMono-VariableFont_wght.ttf`; drop it from the list.
- `tests/e2e/users.spec.ts:110` -- asserts lowercase `refused`/`allowed`; update to words.
- `tests/e2e/profile.spec.ts` -- reuse its `signIn`, `addUser`, `addCandidate` patterns for the new spec.

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css` -- delete font faces and serif/mono tokens; set h2/h3/h4/.eyebrow to the DESIGN.md CSS block -- REQ-01..04, 08.
- [x] `public/fonts/` -- delete the four TTFs -- REQ-02.
- [x] Table headers (4 files) -- `text-[13px] font-semibold text-espresso`, no mono/uppercase/tracking -- REQ-03, 06–08.
- [x] Badges (4 files) -- `text-xs font-semibold`, no mono/uppercase/tracking; version tag `text-xs`; access log outcome via a word map `{allowed: "Allowed", refused: "Refused"}` -- REQ-03, 06–08, 10.
- [x] Inline labels and header role tag (4 files) -- `className="eyebrow"` (or `text-[13px] font-semibold text-espresso` where the colour must stay inherited) -- REQ-03, 07, 08.
- [x] Mono numbers, dates, IDs (5 files) -- `font-mono` → `tabular-nums`; 10/11px → `text-xs font-semibold` -- REQ-06, 07, 09.
- [x] `history-card.tsx` -- reason `<q>`: drop `italic`, add `border-l-2 border-alabaster pl-2` -- REQ-05.
- [x] Small regular text (listed in Code Map, and any more the new spec finds) -- add `font-semibold` -- REQ-07.
- [x] `src/identity/email-templates.ts` -- header `<p>` to sans stack, `font-size:13px;font-weight:600;color:#5F483D` -- REQ-01.
- [x] `tests/integration/email-template.test.ts` (new) -- assert the header style: sans stack, no `Roboto Mono`, no `uppercase`, no `letter-spacing` -- REQ-01.
- [x] `tests/e2e/typography.spec.ts` (new) -- sign in as admin, seed one role with a candidate declined then reopened, an interviewer refusal in the access log; visit Roles, the role, the profile, the add-candidate dialog, Users, Access log, Sign-in; per page run one `page.evaluate` over visible text elements checking REQ-01, 03, 04, 06, 07, 08; record font requests via `page.on("request")`; check REQ-05, 09, 10 on their elements -- all REQs.
- [x] `tests/e2e/sign-in.spec.ts`, `tests/e2e/users.spec.ts` -- drop the font path; expect "Refused"/"Allowed" -- keep suites green.
- [x] Screenshots (deviceScaleFactor 2) before and after of roles list, a candidate profile and the add-candidate dialog into `…/tickets/story-readable-type-in-the-staff-app-screens/` -- review evidence.

**Acceptance Criteria:**
- REQ-03: WHEN `grep -rnE "font-mono|font-serif|uppercase|tracking-|italic" app src` runs, the only match shall be the h1 rule in `app/globals.css`.
- REQ-02: WHEN the app is built, the hiring dashboard shall serve no file under `/fonts/`.

## Implementation Notes

- Environment (2026-12-14): `npm ci` done; local Postgres 16 on localhost with role `hd`/`hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`. A dev server (`npm run dev`, port 3000, `.env.local`) is running for screenshots; leave it running and do not use port 3000 for anything else. Chromium is preinstalled at `/opt/pw-browsers` (build 1243); never run `playwright install`, run e2e with `--trace off`. If Playwright wants another build, point it at the installed one without committing the workaround (e.g. a scratch `PLAYWRIGHT_BROWSERS_PATH` folder of symlinks, or `launchOptions.executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'` in an uncommitted config copy). Do not commit, push or take screenshots; the builder session does those. No Cloudflare or Neon calls.
- Built (2026-12-14): implemented per plan; review pass 1 patches applied (access-log time `tabular-nums`, h2 `text-xl`, e2e walk covers inputs and textareas, `/fonts/` 404 check, comment). The font file deletions landed in plan commit b15bca6 because they were staged when it was made.
- Verification by the builder session: typecheck and lint clean; `npm test` 247 passed; `npm run e2e -- --trace off` 12 passed (Playwright pointed at the preinstalled Chromium 1243 through an uncommitted `PLAYWRIGHT_BROWSERS_PATH` symlink folder); acceptance grep matches only the h1 rule. Screenshots before and after (scale 2) in `story-readable-type-in-the-staff-app-screens/`.
- `AGENTS.md` written by `next dev` was left out of the change (review finding 1).
- **2026-12-14, preview check (hiring manager).** After PR #16 merged (e95c1fd) and deployed, the hiring manager ran all eight Safari preview checks and all passed. Story accepted.

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens), 2026-12-14:** 8 findings: high 0, medium 1, low 4, false 0, rejected 3 (one deferred).

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `AGENTS.md` (Next.js auto-generated agent rules) in the diff | medium | patch | `next dev` wrote it during screenshots; it adds standing agent instructions outside this story. Left untracked, not committed. |
| 2 | Access log Time column lacks `tabular-nums` (DESIGN.md rule 6) | low | patch | Confirmed at `access-log/page.tsx:98`; added `tabular-nums`. |
| 3 | Setup stage number `#8b8885` lighter than rule 7's `#6d6a66` | low | defer | Real, but the ticket's invariant forbids colour changes; recorded in `deferred-work.md` for Sally. |
| 4 | h2 at 24px (`text-2xl`) above DESIGN.md's 20–22px | low | patch | Confirmed in 7 places; set to `text-xl` (20px), as Sally's build list item 8 suggested. |
| 5 | e2e walk skips `<input>`/`<textarea>` text | low | patch | Elements without child text nodes were skipped; the walk now includes visible text inputs and textareas. |
| 6 | No positive check that `/fonts/` serves nothing | low | patch | Added a 404 request in `typography.spec.ts`. |
| 7 | Misleading admin-creation comment; access-log 200-entry window | low / maybe-false | patch (comment) / reject (window) | Comment reworded. The window holds with today's specs (a handful of entries per spec); no reachable failure shown. |
| 8 | Plan tasks unchecked, triage log empty | false | reject | Names no defect in the code; the plan is updated at the end of this step. |

## Design Notes

- Reuse `.eyebrow` for inline labels instead of adding `.data-label`; the build list allows either and one class is simpler. Table headers keep inline utilities since each `<th>` already carries padding classes.
- The e2e check walks elements with a direct non-empty text node and `offsetParent !== null` (plus `<option>` excluded), so hidden and empty wrappers do not count. Font family check: `getComputedStyle(el).fontFamily` starts with `-apple-system`.
- Access log outcome: a small local map in the page, not a change to stored values or `src/` model.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm test` -- expected: all integration tests pass, including the new email template test.
- `npm run e2e -- --trace off` -- expected: all specs pass, including `typography.spec.ts` (point Playwright at `/opt/pw-browsers` build 1243 through the story 2.1 symlink workaround if the pinned revision is missing).
- `grep -rnE "font-mono|font-serif|uppercase|tracking-|italic" app src` -- expected: only the h1 line in `app/globals.css`.

**Manual checks (if no CLI):**
- Before/after screenshots show sans sentence-case labels, bold sans h2, upright history reasons, unchanged layout and colours.
