# Story 22.13: Inspiration and additional attachments on a request

Status: agreed by the hiring manager 2026-12-26 ("Ready to build"), not built. No code exists yet. Drawings: `ux-comms-rethink-2026-12/attachments-1-form.jpg` and `attachments-2-request.jpg` (`mockups-attachments.py` makes them). Migration: 0092 (0091 is time off's).

The hiring manager, in order: "how aobut you can uplaod an attachemtn for design inspieration and it's optional to tell us what you like about the inspiration"; "there shoudl really be two attahcment spots. One for design inspriation and one for additonal attachments (think templates, brand docs, etc)"; "for addtional attachments also allow someone to add a link".

The first list below is what they saw and settled. Everything marked **(proposed)** is this thread's choice, not theirs. Before saying "Ready to build" they were told of these: who may remove and that it asks first, who and when on later ones, the count on the design card and no email, nothing added after "not this time", files deleted when a request is taken back, old links kept, and inspiration going to "Designs you like".

## What they settled
- Two spots on the request form, both optional, and so is every note.
- **Design inspiration**, in "Design something", right after "Which words fit the look?". "Do you have any inspiration?", "Something you've seen, or something we made before." Add a picture or file, or paste a link. Each asks "What do you like about it?" (placeholder "The colors, the lettering, the feel…").
- **Additional attachments**, its own part at the end of the form, above "Someone else has read this over", whatever was asked for. "Anything we need to do the work: a template, a brand guide, a logo, a schedule." Add a file, or paste a link. Each asks "What is it for?" (placeholder "Use this layout, follow these colors…").
- Up to 10 in each spot, links counted. A file up to 25 MB. A video is a link.
- On the request the two are separate lists. The note stands first and the file name or address under it; without a note, only the name. A picture shows small beside it. Each file has a download, each link opens in a new tab.
- The asker, and whoever handles requests, can add to either list later.
- Seen by the asker, whoever handles requests, and whoever has a job on that request. Nobody else.
- The design card has "Files: 4 to add to their form" and Download all, with the files of both spots. Nothing is sent to the design team from here.

## Who and when
| | Before it is answered | After a yes | After "not this time" |
| --- | --- | --- | --- |
| Asker (`communications.view`) | Add, change notes, remove, on "Change it"; add on the request page | Add on the request page | Open only |
| Handles requests (`communications.manage`) | Add on the request page | Add on the request page | Open only |
| Has a job on it (`communications.own_job`, module or not) | cannot be yet | Open and download only | Open only |

- **(proposed)** Remove on the request page: whoever added it, and whoever handles requests. It asks first ("Remove this?", "Yes, remove", "Keep"), like a job does.
- **(proposed)** Something added after the day the request was sent says who added it and when ("Added by you January 12").
- **(proposed)** After the brief was sent, the design card says how many were added since, because nothing else tells anyone. No email, and no number in the menu.
- **(proposed)** Adding one does not move the request's stamp (`updated_at`), so whoever is half way through answering does not lose it. Do lock the request row and count under the lock.
- Someone else's request, and its files, answer as if they were not there (404).

## Files **(proposed)**
- Inspiration: JPEG, PNG, HEIC, WebP, GIF, PDF, Word.
- Additional: the same, and PowerPoint, Excel, Illustrator, Photoshop, InDesign, EPS, SVG, ZIP.
- Decide what a file is from its first bytes, not its name (`src/receipts/file-kind.ts` does this for four kinds). Office files and ZIP share one signature, so there the ending of the name decides among them. An Illustrator file usually starts like a PDF.
- Only pictures the browser can draw and PDFs may open in place. Everything else, SVG and HEIC above all, is sent as a download, `application/octet-stream`, with `nosniff`, `no-store` and the sandbox policy the receipts route uses. Never serve an SVG inline.
- Keep the name it came with (unlike receipts): the brief and the ZIP need it. Use `contentDisposition()` and `safeZipName()`; give two of the same name a number in the ZIP. No file name, address or note in logs or audit events.
- A small JPEG for the list is made in the browser (`copiesOf` in `app/(staff)/receipts/process.ts`); without one, an icon. Check its bytes and size on the server.
- Say what is wrong in plain words on the file itself: "Larger than the 25 MB limit." or "We can't use this kind of file. Try a PDF or a picture." The other files and the form stay.

## Links **(proposed)**
- `http` or `https` only, up to 500 characters, no spaces. "example.org/page" gets `https://` put before it. Anything else: "Paste the whole link, starting with https://".
- Shown as the address without `https://`, shortened by the layout, never cut in what is stored. Opens in a new tab with `noopener noreferrer`. The portal never fetches it: no preview, no picture.

## Sending
- A file goes up as soon as it is picked, one per request to the server, through a route and not a server action (see `receipts/upload/route.ts`: same origin, session, permission and length checked before the body is read). It belongs to nobody's request until the form is sent; until then only the person who added it can open it.
- Send waits: while a file is on its way the button says so and cannot be pressed. One that failed offers "Try again" and can be removed.
- The form sends ids and notes. Take only files this person added that are on no request yet, or that are already on this one.
- Inspiration is kept only when "Design something" is picked. Unpicking it and picking it again in the open form loses nothing.
- A form with only an added file counts as unsaved work (`useUnsavedGuard`).
- A form left open from before the release sends no attachments field: leave what is there alone.

## The old link question
"A link to something you like" (`links` in `request.ts`) goes from the form. Requests that have an answer to it still show it, in "What was asked" and in the brief, and keep it when they are changed. Do not move old answers in the migration.

## The design brief
- The design team's form has its own "Designs you like" (`inspiration` in `BriefValues`). Inspiration goes there, one a line: `supper-table.jpg: The warm colors, and that it looks homemade`. A link is written in full. An old `links` answer stands first.
- Additional attachments go at the end of `description`, after an empty line, under "Files to use:", in the same way.
- The drawing shows both in Description. This is the better place for the first, and the one thing here that differs from the picture.
- Stay under `BRIEF_TEXT_MAX`. A brief someone has already edited is not rewritten when a file is added; the list and Download all still have it.
- Download all: a ZIP, written as a stream (`src/core/zip-stream.ts`). With one file, that file. Links are not in it. With no files, no row.

## When a file goes
- Removed from a request, or the request taken back: its row goes, and its stored keys go into `storage_deletion` in the same transaction. The daily run deletes them. Deleting the request cascades to the rows, so queue the keys before it. Find every place that deletes a request.
- Picked but never sent: the daily run removes those older than one day.
- **`runDailyPurge` does nothing before `PURGE_STARTS_ON`, 2027-02-01.** Until then nothing in the queue is deleted by it. Either also try to delete at once, as `removeStored` in `receipts-add.ts` does, or HQ accepts the wait. Do not move that date: it guards applicants' records.
- An upload whose row was not kept deletes what it stored.
- Taking a request off the plan, "not this time", or marking a design done deletes no file. Nothing ages out by itself.

## Data
One table, `communication_attachment`: id, request (null until sent, cascade), spot (`inspiration`, `extra`), position, link or stored file (exactly one, by a check), name, media type, size, small picture's key, note (200 characters), who added it, when. Keys must fit `^[a-z]+/[0-9a-f-]{36}$`. Same private bucket as receipts; no new service, setting or permission.
- A limit on files one person has picked and not sent, 40, so the store cannot be filled.
- Add the table to the leaving and reset paths where the others are, and set the journal's `when` by hand above the last one.

## Places to touch
- Form `requests/ask-form.tsx`; page `requests/[id]/page.tsx`; card `requests/design-card.tsx`; `communication-requests.ts`, `communication-answers.ts`, `communications-design.ts`, `work.ts` (`BriefFrom`), `purge.ts`.
- `FILE_ROUTE` in `app/(staff)/file-opener.tsx`, or a file traps someone in the full-screen app. New routes in `staff-access.test.ts`.
- Icons to add in `app/ui/icons.tsx`: a paperclip, a light bulb, add picture, add file.
- The step for new staff that shows this form, if one names the old link question.

## Tests
Who can open, add and remove, in each state above, the job owner without the module among them; another person's unsent file; wrong kinds, one with a false name; too large, too many, two at once at the limit; an SVG is never inline; links of other kinds (`javascript:`); taking back queues every key; the brief's words; the ZIP with two files of one name; an old request's link; a send without the field. In the browser: phone and desktop, a file, a link, a failed upload, both lists, Download all, 320 px, light and dark, accessibility.
