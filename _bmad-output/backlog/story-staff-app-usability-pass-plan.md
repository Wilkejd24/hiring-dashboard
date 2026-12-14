---
title: 'Staff app usability pass: drag to reorder stages, clickable-looking controls'
type: feature
ticket: 'story-staff-app-usability-pass'
created: '2026-12-14'
status: built
baseline_revision: '358a47cdc3b806b578355dd37ef70a3fddfa25f4'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - "_bmad-output/backlog/story-staff-app-usability-pass.md"
  - "docs/brand/DESIGN.md"
  - "app/globals.css"
  - "app/(staff)/roles/ui.tsx"
  - "app/(staff)/roles/[roleId]/setup/stage-editor.tsx"
  - "tests/e2e/typography.spec.ts"
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-01, REQ-02, REQ-03, REQ-04, REQ-05

**Problem:** Stages can only be reordered one step at a time with ↑/↓ buttons, and the staff app's buttons and links show no pointer cursor and no hover change, so they do not look clickable.

**Approach:** Add pointer-event drag reordering (mouse and touch, no library) to the stage editor that commits through the existing `change()` → `saveStagesAction` path, keep ↑/↓; add one app-wide "interactive states" rule set (cursor, hover, focus) in `app/globals.css` plus hover classes on the shared button styles, and record the look in DESIGN.md.

## Boundaries & Constraints

**Always:** A dropped order is saved exactly as a ↑/↓ move is: Draft saves at once into version 1, past Draft waits for Save stages and creates the next setup version; audit (`role.stages_changed`) and history behaviour unchanged. Disabled controls keep `cursor: not-allowed` and show no hover change. Colours only from DESIGN.md tokens (plus the one hover shade recorded there). Synthetic test data only.

**Never:** No drag library, no HTML5 drag-and-drop API (unreliable with touch on iOS Safari). No server, schema or migration change. No change to stage-editor rules (max stages, remove-in-use refusal, rename). No `outline: none` on any control. No UX audit beyond REQ-01..05.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-01 | Mouse drag, Draft | Drag stage 1's handle below stage 3 | Order becomes 2,3,1,…; "Stages saved."; order survives reload | Save failure: error box, Draft reverts to saved order |
| REQ-01 | Touch drag | Touch drag stage 4's handle above stage 2 | Stage moves to position 2 | No page scroll while dragging the handle |
| REQ-01 | Drag past Draft | Open role, drag a stage | Order changes locally, version banner shows; Save stages creates next version | Discard changes restores saved order |
| REQ-01 | Cancel | Esc during drag, or pointercancel | Order returns to the order at drag start; nothing saved | — |
| REQ-01 | Drop in place | Drag and release at the same position | No save call, no message | — |
| REQ-02 | Keyboard | Focus "Move X down", press Enter / Space | Stage moves down one; ↑ disabled on first, ↓ on last | — |
| REQ-03 | Pointer cursor | Hover any enabled button, link, summary or menu item on staff pages | Computed `cursor: pointer` | Disabled: `not-allowed` |
| REQ-04 | Hover change | Hover any enabled button or link | At least one of background, border, text colour, text-decoration line/thickness changes | Disabled: no change |
| REQ-05 | Focus ring | Tab to a button or link | 3px solid Espresso outline, 2px offset | — |

</frozen-after-approval>

## Code Map

- `app/globals.css` -- `@layer base` already has the focus ring (`:focus-visible { outline: 3px solid var(--ccc-espresso); outline-offset: 2px }`); keep it. Add the interactive-state rules here. Tailwind v4 preflight gives buttons the default cursor and sets `a { text-decoration: inherit }`, so use real selectors (not `:where`) so they beat preflight; utilities still win because they are in a later layer.
- `app/(staff)/roles/ui.tsx` -- `primaryButton`, `secondaryButton`, `textButton` constants used by ~12 files; add hover here once.
- `app/(staff)/roles/[roleId]/setup/stage-editor.tsx` -- `move(index, by)` and `change(next)` (Draft → `save`, else `setStages`); `iconButton` constant for ↑/↓/✕. `list` ref on the `<ol>`; rows have `data-testid="stage-row"`. Reuse `change()` for drop; do not touch `save()`.
- `src/hiring/setup-definition.ts` -- pure stage helpers (`sameStages`, `MAX_STAGES`); add a pure `moveStage(stages, from, to)` here.
- Raw-styled controls not using the shared constants (find with grep `<button|<Link|<a |<summary` under `app/`): e.g. header nav links in `app/(staff)/layout.tsx` (already `hover:underline`), `bg-terracotta` sign-in button in `app/sign-in/`, two `border-charcoal bg-white` buttons (import), `underline underline-offset-4` buttons/links, menu items in `status-menu.tsx`/`move-menu.tsx` (already `hover:bg-porcelain`), rating control in `rating-control.tsx`, tab links in `role-header.tsx`, chips in `roles/[roleId]/page.tsx`. Replace with shared constants where the look matches; otherwise add the matching hover class from Design Notes.
- `tests/e2e/typography.spec.ts` -- pattern to copy: sign-in via captured email, `addUser` via `pg`, sweep over staff pages.
- `tests/e2e/roles.spec.ts` -- existing stage-editor flows (↑/↓ unchanged, must stay green).
- `tests/integration/` -- vitest's only include path; put the pure helper's unit test here.

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css` -- in `@layer base` add: `cursor: pointer` for `a[href]`, `button:not(:disabled)`, `summary`, `[role="button"]`, `[role="menuitem"]:not([aria-disabled="true"])`, `select:not(:disabled)`, `input[type="checkbox"]:not(:disabled)`, `input[type="radio"]:not(:disabled)`, `input[type="file"]:not(:disabled)`; `a[href]:hover { text-decoration-line: underline; text-decoration-thickness: 2px }`; `button:not(:disabled):hover { text-decoration-thickness: 2px }`; add token `--ccc-terracotta-hover: #A5643E` and map `--color-terracotta-hover` in `@theme inline` -- one rule set for every control.
- [x] `app/(staff)/roles/ui.tsx` -- `primaryButton`: `no-underline enabled:hover:bg-terracotta-hover enabled:hover:border-terracotta-hover`; `secondaryButton`: `no-underline enabled:hover:bg-alabaster`; `textButton`: `enabled:hover:decoration-2` -- shared look. (`enabled:` keeps disabled buttons unchanged; for a `<Link>` using these, `enabled:` does not match, so link-styled buttons use `hover:` variants — add a `primaryLink`/`secondaryLink` pair only if such links exist.)
- [x] `app/(staff)/roles/[roleId]/setup/stage-editor.tsx` -- `iconButton` gets `enabled:hover:bg-alabaster enabled:hover:border-charcoal disabled:cursor-not-allowed`; add a drag handle per editable row and pointer-event drag (Design Notes) that ends in `change(next)`; keep ↑/↓/✕ -- REQ-01, REQ-02.
- [x] `src/hiring/setup-definition.ts` -- add `moveStage<T>(list: T[], from: number, to: number): T[]` (new array; out-of-range or same index returns a copy) and use it in `move()` and the drag.
- [x] Raw-styled controls across `app/` (Code Map list) -- give every enabled button and link a hover change and no stray underline on box-styled links -- REQ-03, REQ-04.
- [x] `tests/integration/stage-order.test.ts` -- unit-test `moveStage` (down, up, to ends, same index, out of range).
- [x] `tests/e2e/usability.spec.ts` -- new spec, synthetic data: (a) Draft role: mouse drag stage 1 below stage 3 → order, "Stages saved.", reload keeps it; Esc mid-drag reverts; (b) touch drag via CDP `Input.dispatchTouchEvent` (touchStart/touchMove/touchEnd on the handle) moves a stage; (c) keyboard: focus "Move … down", press Enter then Space → order; first ↑ and last ↓ disabled; (d) past Draft: drag shows the version banner, Save stages → "Saved as setup version 2."; (e) style sweep over roles home, role candidates, setup, a profile, users, access log: every visible enabled `button, a[href], summary` has computed `cursor: pointer` and a computed-style difference on `hover()` (background-color, border-color, color, text-decoration-line, text-decoration-thickness); each shared style (primary, secondary, text, icon) is named in at least one assertion; Tab to a button → outline 3px solid rgb(95, 72, 61).
- [x] `docs/brand/DESIGN.md` -- add "### Interactive states" under "App typography (staff app)" with the table from Design Notes.
- [x] `README.md` -- one line under Roles and candidates "Stages and setup versions": stages reorder by dragging the handle or with ↑/↓.

**Acceptance Criteria:**
- REQ-01: WHEN the hiring manager drags a stage's handle with a mouse or by touch and releases it, the stage editor shall show the stage at the drop position and save it through the existing stage-save path.
- REQ-02: The stage editor shall keep the ↑ and ↓ buttons, operable with Enter and Space.
- REQ-03, REQ-04, REQ-05: WHEN the e2e style sweep runs over the staff pages, every enabled button and link shall have a pointer cursor and a hover change, and a focused button shall show the 3px Espresso ring.

## Implementation Notes

- Drag listens for move, up, cancel and Esc on `window` (not only on the captured handle): React moves the dragged `<li>` when a row goes down, which drops pointer capture. Each reorder renders with `flushSync`, so the next move measures rows in their new places. The latest order lives in the drag ref, and the drop calls `change(drag.order)`.
- While dragging, `overflow-anchor: none` and the `stage-dragging` class (globals.css: `cursor: grabbing !important` on every element) are set on `<html>`, restored on drop/cancel. Without it, Chrome's scroll anchoring shifts a scrolled page as rows swap and the row overshoots (found by the e2e past-Draft drag).
- On editable rows where dragging is not available (saving, or one stage) an empty spacer keeps the row layout steady.
- Box-styled links in server components (Import CSV, stage chips) get the hover classes inline: `ui.tsx` is a client module, so its constants cannot be used there. No `primaryLink`/`secondaryLink` was needed.
- The e2e sweep counts a thicker underline only when an underline is drawn, so a button's 2px thickness on its own is not a visible hover change.

- Verification extension (requested by the user mid-build): WebKit installed outside the repo; `playwright.config.ts` gains an opt-in `webkit` project (`E2E_WEBKIT=1`, usability spec only). In WebKit the touch steps (Chromium DevTools touch events) are replaced by the same move with the mouse. Final run: 393 vitest tests, 16/16 e2e (15 Chromium + usability in WebKit).

## Plan Change Log

## Review Triage Log

Pass 1 (quick lens): high 0, medium 0, low 6, false 0, maybe-false 0. All routed to patch.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | status-menu disabled item uses `not-allowed`; DESIGN.md and move-menu say default cursor | low | patch | `status-menu.tsx:114` has `disabled:cursor-not-allowed`; change it to `disabled:cursor-default` |
| 2 | Rating "Clear" button has no `not-allowed` cursor while disabled | low | patch | `rating-control.tsx` Clear is `disabled={pending}` with no disabled cursor; add `disabled:cursor-not-allowed` |
| 3 | Large Terracotta buttons (sign-in, user forms) differ from DESIGN.md Primary row (no border, 70% disabled) | low | patch | Add the large-button variant to the DESIGN.md table rather than restyling them |
| 4 | Grabbing cursor flips over buttons and inputs during a drag | low | patch | Only `body.style.cursor` is set; force `grabbing` on all elements while dragging |
| 5 | pointercancel path in matrix row REQ-01 Cancel not tested | low | patch | spec covers Esc only; add a CDP `touchCancel` case |
| 6 | Drop index measured on `<li>`, which can include the remove-error box | low | patch | measure the `[data-testid="stage-row"]` inside each `<li>` |

## Design Notes

**Interactive states (record in DESIGN.md):**

| Control | Rest | Hover | Disabled |
|---|---|---|---|
| Primary (Terracotta fill) | `#BF6F42` | fill and border `#A5643E` (Terracotta 82% + Charcoal 18%) | 50% opacity, `not-allowed`, no hover |
| Secondary / outlined (white) | white | background Alabaster `#EBE0C9` | same |
| Icon button (stage ↑ ↓ ✕) | white, Alabaster border | background Alabaster, Charcoal border | 40% opacity |
| Text button and link | underline 1px, or none | underline 2px (appears on links without one); colour unchanged | — |
| Menu item | white | Porcelain (unchanged) | default cursor |
| Drag handle | `⠿`, `cursor: grab` | — | while dragging `grabbing` |

All enabled buttons, links, summaries and menu items: `cursor: pointer`. Focus: unchanged 3px Espresso outline, 2px offset, on `:focus-visible`.

**Drag (pointer events, no library):** handle is a `<span aria-hidden="true" data-testid="stage-drag-handle">` before the stage number, classes `cursor-grab touch-none select-none`; not a tab stop (keyboard uses ↑/↓). Only when `editable`, not `pending`, and 2+ stages.

```ts
onPointerDown(e, i): if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
  drag = { id: stages[i].id, start: stages }      // useRef
onPointerMove(e): if (!drag) return; to = index of row whose vertical midpoint the pointer is above (else last);
  from = current index of drag.id; if (to !== from) setStages(s => moveStage(s, from, to))
onPointerUp: end = current stages; drag = null; if (order differs from drag.start) change(end)  // change() saves in Draft
onPointerCancel / Esc keydown on window while dragging: setStages(drag.start); drag = null
```

Row midpoints come from `list.current.children[i].getBoundingClientRect()` at each move. The dragged row gets `bg-porcelain shadow-md` and `cursor-grabbing` on `body` while dragging. In Draft, `change()` must receive the final list (not read stale state) — keep the latest list in a ref.

**Keep repeating vs consolidate:** raw class strings that equal a shared constant are replaced by it; others get the hover class inline — no new abstraction beyond the constants.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: no errors
- `npx vitest run tests/integration/stage-order.test.ts tests/integration/roles.test.ts` -- expected: pass (local Postgres `postgres://hd:hd@localhost:5432/hiring_dashboard_test`)
- `npx playwright test tests/e2e/usability.spec.ts tests/e2e/roles.spec.ts tests/e2e/typography.spec.ts --trace off` -- expected: pass (local Postgres `hiring_dashboard_e2e`)

**Manual checks (if no CLI):**
- Safari (no WebKit in this container): drag with trackpad, drag by touch on iPad/iPhone, ↑/↓ by keyboard, hover on a primary and a secondary button.
