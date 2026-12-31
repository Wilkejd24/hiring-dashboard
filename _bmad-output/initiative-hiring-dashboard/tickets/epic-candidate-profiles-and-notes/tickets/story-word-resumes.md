# Story: A Word resume opens in the portal

Hiring manager, 2026-12-31: "i've had several candidates tun in docx resumes but i can't see them in the portal, i have to download them".

## Today
A PDF or a picture shows on the candidate's page, on Review and in the viewer (`components/files/document-viewer.tsx`, `overview-document.tsx`, `review-resume.tsx`). A `.docx` says "Preview isn't available for this file type." About a quarter of the files candidates sent are `.docx`; none are `.doc` or `.odt`.

## Requirements
1. A `.docx` opens wherever a PDF does, the same way: in the viewer (phone included), on the candidate's page from 1100px, and on Review from 760px. Every place that opens a candidate's document through these pieces gets it, without a copy of the code.
2. It looks like a document: white pages, headings, bold, lists, tables, columns, links and pictures, close to how it was made. In dark mode the page stays white, as a PDF does. On a phone it fits the width and can be read without sideways scrolling.
3. It says once, quietly, by the file: "Word files can look a little different here. Download it to see it exactly." Download stays where it is.
4. While it opens: the same "Opening ..." as today. If it can't be shown (damaged, locked with a password, too big once unpacked): "This Word file can't be shown here. Download it to read it." with Download. Never a blank box.
5. `.doc`, `.odt` and text files stay as they are.

## Safety: these files come from strangers
- Nothing in the file can run or reach out. Show it in a frame that allows no scripts, with a content policy that loads nothing from any other site: no remote pictures, fonts or styles. Links open in a new tab with `noopener noreferrer`, only `http`, `https`, `mailto` and `tel`; anything else is plain text.
- The unpacked size is checked first with what is there (`zipGrowthWithin`, `MAX_DOCX_GROWTH_BYTES` in `data/core/text-extraction.ts`), before anything unpacks it.
- The file never leaves the portal: no Google, Microsoft or other viewer, and no AI.
- The same short-lived link, permission check and log entry (`document.previewed`) as a PDF. No new way to read a document.
- Comments and tracked deletions in the file are not shown.
- What is made to show it is not stored. No migration.

## How (HQ's suggestion; choose by trying)
Two free ways: `docx-preview` in the browser (nearer to the real layout, a new package) or `mammoth`, already here (simpler: loses columns, fonts and text boxes). Try both on five made-up resumes: plain, two columns, a table layout, text boxes with a picture, and one from Google Docs. Use the one that reads best and meets every point under Safety; say why in the PR. Whichever it is loads only when a Word file is opened, and adds nothing to other pages or to the server's start.

## Tests
- Made-up files only, no real person's resume.
- A file with a script, an `onerror`, a `javascript:` link and a remote picture: nothing runs, no request leaves the site.
- A damaged file, a password-locked one and one that unpacks too large each give the words in 4.
- Someone who may not see the candidate cannot get it.
- `documents.spec.ts` expects "no preview" for Word today: change that to the new behavior, and keep the no-preview check with a `.doc` or `.odt`.
