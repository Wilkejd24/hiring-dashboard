# Story 22.16: A request starts with its kind

Status: agreed by the hiring manager 2026-12-31 ("Looks good, build it") after trying it, not built. Reference: `ux-request-form-2026-12/try-it.html`; open it, it is the form. Its words, order, required marks and what opens what are the agreement. Where this story and the page differ, this story says why. Migration: one, small (see Data).

They were told, and answered yes with these in: eight kinds, Website change and Big event among them; no name, email or billing number; no time frames; promotion lists our channels and Communications decides; one request can hold several kinds; the design team's questions are filled from the answers. What is marked **(proposed)** is this thread's choice and they were not told.

This replaces, for new requests, the form of 22.5 and the design questions of 22.14, and "no print jobs" from before. Website and Church Center stay out as places on the plan: a website change is a job, not a place.

## How it works
1. **New request** opens on "What kind of request is it?", a table: kind, and what to use it for. Nothing else.
2. Picking one folds the table into a bar with "Change", and shows the basics and that kind's questions. "Change" brings the table back; answers already typed stay.
3. "Need something else for this too?" adds another kind to the same request: Graphic design, Promotion, Sign-up, Video, Printing, Website change, whichever are not there. Each added one can be taken off. Not offered for Big event or Something else **(proposed for Something else; the page offers it there, either is fine)**.
4. The end: "Anything else we should know?", files where a kind has no spot of its own, "Someone else has read this over", Send request.

Kinds and the needs they are: Graphic design `design`, Promotion `tell`, Sign-up `signup`, Video `video`, Printing `print` (new), Website change `web` (new), Big event `event` (new), Something else `other`.

## What each kind asks
Labels, hints and examples are in the page. R = required.

**Basics.** What is it for? R. Who is it for? R, only with design, promotion, sign-up, video or big event. When is it? (On a date, Not sure yet, Not an event) with promotion or sign-up. Date R, time and place: with promotion or sign-up on a date, and always for a big event.

**Graphic design**
- What do you need made? R. What is the something else? R when picked.
- New, a change or a template (starts on New).
- Template: where will you fill it in R, who will fill it in, what changes and what stays R.
- Change: what should change R, and the one we have (file or link).
- A piece on paper, not a change: What size? R; Which way up? for the first three sizes (starts on You choose); One side or both? for a flyer, calendar or something else.
- Not a change: Tell us about it R, the look, inspiration, Do you need us to find photos? (starts on No; not for a logo alone).
- New: What exact words must be on it?, Are the words final? R.
- When do you need it? R, and why that day. Asked always, also when the event has a date.
- A piece on paper: Do you want us to print it? (starts on No). Yes asks how many R, what paper R (not for a sign or banner), staple. For a change it asks size and sides too, because nothing above did.
- Would you like to talk it over first? (starts on No). Yes asks when they could meet R.

**Printing.** The file to print R: a file, a link, or "Communications already has the file". What do you want printed? R (pages, flyers or cards; booklet; poster; banner; name tags; stickers; something else R). What size? R. How many? R, a whole number. What paper? R for pages and booklets. One side or both? for pages. Staple? for pages that are not a postcard. When do you need it? R.

**One list of sizes** for both: Letter page; Large page, 11 by 17; Postcard, 4 by 6; Another size (R what); Not sure. **One list of papers**: Regular paper; Thick paper (cardstock); Not sure, you choose. Never "label" or "banner" paper: "people wouldn't know what label or banner paper is".

**Promotion.** As today: why R, the one thing R, cost, who answers questions, when to start. New: Where would you like it? R: Friday email, Slides, Stage, Social, You choose. For "Not an event", also when to stop.

**Sign-up**, **Video** and **Something else** as today, and Video gets "talk it over first".

**Website change.** Which page? R. What should change? R. Files. When R.

**Big event.** Tell us about it R. What do you think you'll need? (the other kinds, or Not sure). When could you meet? R.

No lead times on the form: no column in the table, and `HowEarly` goes from the form **(proposed: the page they tried has none)**. The settings, the dates worked out from them and what the waiting list marks as short stay as they are.

## What was compared
| Another church's form | Here |
| --- | --- |
| Name, email | known from sign-in |
| Billing account number | no |
| Time frames in the table | no |
| Print: size, paper, options | plain words; sides and stapling apart; asked only where they mean something |
| "Yes, print it" on a design, with all print questions always in sight | they open on Yes, and are required then |
| Ways to promote | our four channels and "You choose" |
| Times to meet, required for promotion and video | big event only; a choice for design and video |
| One type for each request | one to start with, more can be added |

## The design team's form
The brief (`design-brief.ts`) fills what it leaves open today. For requests from this form only; older ones keep their brief.
| Theirs | From |
| --- | --- |
| Is the text final? | new: the answer. A change: yes. A template: no, its words change each time **(proposed)** |
| Sizes | slides and social as today. Letter, Tabloid and postcard by the size and which way up. "You choose" ticks the upright one, and the description says "Either way up is fine." **(proposed)** "Another size" goes in the description as today. "Not sure" ticks nothing, and the brief says it must be picked before sending |
| Designs you like | "No examples given" when there are none |
| File types | also .png for a logo. Adobe files stay for the person sending it |
| Stock photos | the answer; no for a change |
| What are you looking for? | as today, and "Both sides." or "One side." after the size |

A saved brief someone changed is not rewritten, as today.

**The AI draft (22.15).** `BriefInput.size` gets the size, which way up and sides in words. Nothing about printing, meeting or photos is sent. Add to the instructions' "Never ask about" line: "whether the words are final, photos, printing or paper". `sizeAndDayLines` writes the size for both, so change it there once. Run test requests 1 to 3 of that story again.

## For whoever handles it
- The request reads as today, kind by kind; each kind's name is the new one. The page they tried shows a card "What there is to do" beside it: that is "Who does what" of today's answer, not a new card.
- **Yes** makes one job for each kind but promotion, and a Printing job as well when a design is to be printed. One function says which jobs a request makes; the answer form, the server and the lists use it. The day starts as the one asked for, on both the design and its printing; the person answering moves them.
- Job names: Design, Printing, Sign-up, Video, Website change, Meeting (for a big event), Something else.
- Promotion: "Noel would like: Friday email, Slides." above "Where it goes". It ticks nothing: how big it is still fills in the places.
- Talk it over: the line with when they could meet stands at the top of the request until it is answered.
- **Big event**: yes makes the Meeting job. After it, "Add to this" adds the parts to the same request, Printing and Website change too, and now also **Promotion**: how big it is and where it goes, as in a yes. It puts the item on the plan, sets the request's `itemId` and adds `tell` to its needs. Only on an accepted request with no item. The first drawing promised this ("Communications adds each part to this same request").
- Home's Add window does not change; its link opens the new form.
- From a Planning Center event, the name, date, time and place are filled in, the table comes first, and the date fields show for every kind.

## Requests from before
Sent requests keep their questions and answers, also while being changed. `Answers` gets `form: 2` and the old question sets are used without it. A form left open during the release has no `form` and is saved by the old rules. The existing check for requests from before 22.14 stays.

`first` in `Answers` is the kind picked first, for the bar.

## Data
Migration, next free number from HQ (0099 when this was written). It only widens two checks:
- `communication_job.kind` also takes `print`, `web`, `event`.
- `communication_attachment.spot` also takes `print`: the file to print. Without its own spot, a design in the same request would list it as a file to use. It takes the kinds of file `extra` does, and goes to whoever has the printing job.

Answers are jsonb and need none. New keys: for design `size2`, `sizeOther`, `shape`, `sides`, `photos`, `final`, `print`, `copies`, `paper`, `staple`, `talk`, `meet`; for printing its own `print…` keys. **They must be apart**: a request can hold a design and separate printing, each with its size and count. The page they tried shares some of them; that is its one known fault. `size` is taken by requests from before 22.14, so do not reuse it. Better names are welcome.

The server decides what is asked and required, by the same `questionsFor` the form uses. An answer to a question no longer asked is dropped on save. `who is it for` is required only where asked; today's `clean` requires it always.

`neededOn`: a day the asker gave wins, also when the event has a date. Today it counts only without one.

## Where it goes
Look first: `Ask`, `questionsFor`, `Told`, the spots in `attach/`, `AddJob`, `cleanJobs`, `putOnPlanTx` do most of this.
| What | Where |
| --- | --- |
| The kinds: name, line, icon name, order | `data/communications/kinds.ts` |
| Printing's questions, sizes and papers | `data/communications/print-questions.ts` |
| Website change and Big event | a file each, or one named for the kinds it holds |
| Which jobs a request makes | `data/communications/request-jobs.ts` |
| The table, the picked bar, "something else too" | a file each beside `ask-form.tsx` |
| Adding promotion after a yes | its own file in `data/access/` |

`communications-requests.ts` is at 300 lines, `communication-requests.spec.ts` at 291: split by job first, in a commit that changes nothing.

The table is buttons in a list, not a `<table>`, so each row is one press; on a phone the line goes under the name. After picking, focus goes to the heading. Required says "Required" beside the label, and to screen readers. On a failed send, go to the first thing to put right, as today.

## Tests
1. Each kind: what is required, on the server, one missing at a time. The list in the page's own test: design 6 at the start, promotion 6, sign-up 3, video 5, printing 6, website 4, big event 5, something else 2.
2. What opens what: template, change, paper, print yes, talk yes, another size, something else. Answers to closed questions are dropped.
3. A design and separate printing keep their own size and count.
4. The brief for: the Canva calendar, a new flyer, a change, a logo, slides alone, Not sure, Another size. Whole, field by field. An old request's brief is unchanged.
5. The jobs made for every kind, a design with printing, and a request with four kinds.
6. A request from before, from 22.5, 22.14 and this: read, changed and saved without a new question.
7. Adding promotion after a yes; refused twice, on a declined one, and for someone who may not.
8. The print file: who can open it, taken back with the request, not in the design brief.
9. The migration on a table with rows.
10. Browser, phone and computer: the calendar template from start to brief; Soup Supper with a sign-up added; printing with a missing count; from a Planning Center event. No sideways scroll at 320, accessibility check, light and dark pictures.

There today and need new words or steps: `communication-requests*.test.ts`, `design-questions.test.ts`, `communications-notice.test.ts`, `communications-design*.test.ts`, `communication-requests.spec.ts`, `communication-design-questions.spec.ts`, `communication-attachments.spec.ts`, `communications-design.spec.ts`, `communication-brief-draft.spec.ts`. Keep what they check for old requests.

## Not in it
Billing numbers, a paper or stock list, print prices, lead times on the form, sending anything to the design team, changing the website from here, booking the meeting on a calendar, more channels.
