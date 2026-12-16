---
id: 1
type: story
title: "Markdown job descriptions"
parent: epic-job-postings
covers: [E12-REQ-01, E12-REQ-02, E12-REQ-03, E12-REQ-04]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/ux-job-postings.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-job-postings/ux-job-postings/mockups/job-postings.html, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: medium
---

# Markdown job descriptions

## Description

Staff write the public description in Markdown with a toolbar and a Write/Preview editor. The job page renders it safely, and old plain-text descriptions look the same.

**Data:** no migration; the same `role.public_description` column now holds Markdown. **Size:** M.
**Design:** [design notes](../ux-job-postings/ux-job-postings.md) D1–D8, "The description editor", "Accessibility"; mockup `?s=editor`, `?s=editor-preview`, `?s=editor&help=1`, `?s=job-md`; screenshots 01, 02, 03, 05.

## Requirements

- **E12-REQ-01, 02 — Renderer.** New `app/ui/markdown.tsx` exporting `<JobMarkdown source={…} />`, usable on the server and the client. Build it on `react-markdown` with `remark-gfm` (autolinks, lists only; turn tables and strikethrough off by allowlist) and `remark-breaks`. Use `allowedElements` = `p, br, h3, h4, strong, em, ul, ol, li, a` with `unwrapDisallowed`. Never use `rehype-raw` or `dangerouslySetInnerHTML`. Map h1 and h2 to `h3` and h3–h6 to `h4`. Render `em` in 600 weight, not italic. `a` is allowed only for `http:`, `https:` and `mailto:` (anything else renders its text), is underlined `--accent` 600, opens in the same tab, and gets `rel="nofollow noopener"`. Images render their alt text. Code, quotes and tables render as plain paragraphs. Spacing follows the mockup's `.md` rules (15px/1.6 body, 16px 650 h3).
- **Plain-text helper.** New `src/hiring/description.ts` with `descriptionText(markdown: string, max = 160): string`. It removes Markdown (via `mdast-util-to-string` over the same parser), collapses whitespace, and cuts at a word boundary with "…". Story 2 uses it.
- **E12-REQ-03 — Editor.** New `app/(staff)/roles/[roleId]/setup/description-editor.tsx`, a client component, used by `online-applications-form.tsx` in place of the bare textarea. It keeps `name="publicDescription"`, `id="role-public-description"`, the label, `maxLength`, `aria-invalid`/`aria-describedby` and the form's dirty check.
  - Write/Preview tabs: an ARIA tablist with arrow keys. Preview renders the unsaved text through `<JobMarkdown>` in a panel labelled "Preview of public description". An empty description shows "Nothing to preview yet."
  - Toolbar (Write only): `role="toolbar"` labelled "Formatting" with a roving tabindex. Buttons: Heading, Bold (Ctrl/Cmd+B), Bulleted list, Numbered list, Link, each with an `aria-label` and title. Behaviour is as in the design notes. Edits go through `setRangeText` (or `execCommand("insertText")`) and dispatch `input`, so undo and the dirty check work. Focus returns to the textarea.
  - Footer: "Markdown: **bold**, ## heading, - list, [link](https://…)" and "N / 5,000" (tabular numbers; `aria-live="polite"` only within 200 characters of the limit).
  - "Formatting help" `<details>` with the syntax list and "Pictures, tables and HTML are not shown."
  - Hint text: "Markdown formatting is supported. Anyone can read this on the jobs page."
  - System sans 14px (16px below 760px). The textarea is at least 12 rows and auto-grows to 24 rows. Toolbar buttons are 32px (44px below 760px).
- **E12-REQ-04 — Rendering.** `app/(apply)/jobs/[roleId]/page.tsx`: the "About this role" body becomes `<JobMarkdown>` (keep `data-testid="job-description"` on its wrapper). `app/(staff)/roles/[roleId]/setup/page.tsx`: the read-only `dd` renders `<JobMarkdown>`.
- **Icons:** add `Bold`, `Heading`, `List`, `ListOrdered` to `app/ui/icons.tsx` (alphabetical). Make no other change there.

## Invariants & Boundaries

- No migration, no change to validation limits, audit, intake or `listedRolesTx`.
- No HTML from a description ever reaches the DOM as HTML.

### Files this story owns

- `package.json`, `package-lock.json` (`react-markdown`, `remark-gfm`, `remark-breaks`, `mdast-util-to-string` if not already transitive)
- `app/ui/markdown.tsx` (new), `app/ui/icons.tsx` (four icons only)
- `src/hiring/description.ts` (new)
- `app/(staff)/roles/[roleId]/setup/description-editor.tsx` (new), `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx`, `app/(staff)/roles/[roleId]/setup/page.tsx` (read-only description only)
- `app/(apply)/jobs/[roleId]/page.tsx` (description body only)
- `tests/unit/markdown.test.tsx` and `tests/unit/description.test.ts` (new; or the repo's existing unit-test folder), `tests/e2e/job-description.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E12-REQ-01 safe | `<script>alert(1)</script>`, `<img src=x onerror=…>`, `[x](javascript:alert(1))` | Shown as text, no element or handler; the link renders as plain text "x" | unit + e2e |
| E12-REQ-01 format | `## Duties\n- One\n- Two\n**Key** *note* https://example.org` | h3 "Duties", ul with 2 li, strong, em (not italic), autolinked a with rel | unit |
| E12-REQ-01 old text | Plain text with single line breaks and "•" lines | Same lines and breaks as before | unit |
| E12-REQ-02 | `# Big` | Renders h3; the page has one h1 | unit + e2e |
| helper | 400-character Markdown | `descriptionText` ≤ 160 chars, no `*`/`#`/`[`, ends at a word with "…" | unit |
| E12-REQ-03 toolbar | Select "Duties", press Ctrl+B; click Bulleted list on two lines; Link on "site" | `**Duties**`; two lines prefixed `- `; `[site](https://)` with `https://` selected; Ctrl+Z undoes | e2e |
| E12-REQ-03 tabs | Type, switch to Preview with keyboard | Rendered preview of the unsaved text; arrow keys switch tabs | e2e |
| E12-REQ-03 save | Save and continue, reload | Markdown kept; dirty guard behaves as before | e2e |
| E12-REQ-04 | Listed role with Markdown | Job page shows headings, lists, underlined links | e2e |
| axe | Setup Application step (Write and Preview) and a job page with Markdown, 1280 and 390 | No serious or critical issues | e2e |
| All | typecheck, lint, `npm test`, full `npm run e2e -- --trace off` | Pass | CI + local |
| Look | 1280 and 390, made-up data | Matches screenshots 01, 02, 03, 05 | screenshot in PR |
