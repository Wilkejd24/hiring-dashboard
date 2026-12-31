# Story 22.14: A clearer design request

Status: agreed by the hiring manager 2026-12-31 ("Build this form"), not built. No code exists yet. Drawings and research: `ux-design-request-2026-12/`. Migration: none needed (see Data).

The hiring manager: "I'm submitting a desing request right now and finding the form isn't all that helpful. For example, i need a canva template for our monthly printed calendar. When asked "what kind fo job is it" none of the jobs fit and the options are way too limited. I just feel like the options on the form arent' clear enough." And: "the request can wait. I'd rather rehtink it and fix it". On whether the design team makes Canva templates: "they do canva".

Their calendar template is the first real request on it. It is what to try first.

They saw the three drawings and were told the main changes, that old requests keep their questions and answers, 6 weeks for five or more kinds of things, 3 weeks for a logo, and that a brochure gets a booklet's 5 weeks. What is marked **(proposed)** is this thread's choice and they were not told.

## The questions, in order
Only the "Design something" part changes. Inspiration stays where it is, after the look.

| Key | Question | Beside or under it | Example ("Like: …") | Left empty | Asked when |
| --- | --- | --- | --- | --- | --- |
| `pieces` (many) | What do you need made? | Pick all that fit | | Pick at least one. | always |
| `pieceOther` (line) | What is the something else? **(proposed)** | | A sticker for name tags | Say what it is. | "Something else" is picked |
| `make` (one) | Is it new, a change or a template? | | | never empty: starts on New | always |
| `app` (one) | Where will you fill it in? | | | Pick one. “Not sure” is fine. | template |
| `fills` (line) | Who will fill it in? | So we share it with them | Office | may be empty | template |
| `dims` (line, there today) | What size? | If you know | Poster, or 5 by 7 inches | may be empty | not a change, and a piece on paper or a sign is picked |
| `varies` (lines) | What changes each time, and what stays? | | The month, the dates and the events change. Our name and address stay. | Say what changes and what stays. | template |
| `fix` (lines) | What should change? | | The date is June 14. Take off the second phone number. | Say what should change. | change |
| the file or link | Where is the one we have? | Add the file or paste a link. | | may be empty **(proposed)** | change |
| `about` (lines) | Tell us about it | What should people feel or do when they see it? Any idea you already have? | Neighbors who have never been here. They should feel welcome, and come hungry. | Tell us a little about it. | not a change |
| `look` (many, there today) | Which words fit the look? | Up to three | | may be empty | not a change |
| inspiration (there today) | unchanged | unchanged | | | not a change |
| `words` (lines, there today) | What exact words must be on it? | Check names, dates and spelling. | unchanged | may be empty | new only |
| `designBy` (day, there today) | When do you need it? | | | Choose a day. | no event date, as today |
| `designWhy` (line, there today) | Why that day? | If there is a reason | New families start that Sunday | may be empty | no event date, as today |

For a new design `dims` comes after `words`; for a template it sits beside `fills`, as drawn. If one order serves both more simply, use the template's.

Choices:
- **`pieces`**: Slides · Social media picture · Sign-up page picture · Flyer, poster or card · Sign or banner · Calendar or schedule · Brochure or booklet · Shirts or giveaways · Logo · Sermon series look · Something else
- **`make`**: New · A change to one we have · A template we fill in ourselves
- **`app`**: Canva · Word or PowerPoint · Google Docs or Slides · Not sure
- **`look`**: the eight there today, and You choose. It stands alone: picking it clears the other words, and picking a word clears it **(proposed)**.

On paper or a sign: flyer, sign, calendar, brochure, something else.

Give `pieces`, `make` and `app` short ids (`slides`, `social`, `signup`, `flyer`, `sign`, `calendar`, `booklet`, `shirts`, `logo`, `series`, `else`; `new`, `change`, `template`; `canva`, `office`, `google`, `unsure`) so a label can be reworded later. `told()` joins the ids of a `many` question today, so it must learn to show labels.

"New" is shown picked without touching the answers, so an untouched form is not unsaved work. The server keeps `new` when nothing is sent for `make`.

Hiding a question loses nothing in the open form: switching to Template and back brings the words back. The server keeps only the answers to questions that were asked.

### The one we have, for a change
Do not add a third spot: the database allows only `inspiration` and `extra`. Show the `extra` spot inside "Design something" with this heading, and not again at the end of the form. It already takes Illustrator, PowerPoint and ZIP files, which inspiration does not. The brief already lists it under "Files to use:". Switching between the three choices moves the spot and loses no file. If inspiration was already added, keep showing that spot too, so no file disappears unseen **(proposed)**.

## Taken off the form
"What kind of job is it?" (`size`), "What do you need made?" as a text box (`made`), "Where will it be used?" (`used`), "Who will see it, and what do you want them to feel or do?" (`seen`). They become old questions; nobody new is asked them.

## How long it takes
Worked out from the pieces, in one pure function that gives the kinds of job a request holds. Both clocks use it and take the longest: the weeks to ask ahead (`weeksFor`, from Settings) and the design team's working days (`teamDays`).

| Picked | Kind | Weeks (first setting) | Team's working days |
| --- | --- | --- | --- |
| Slides, social, sign-up picture, flyer, sign, calendar, something else | `event` | 2 | 5 |
| Shirts or giveaways | `shirts` | 2 | 5 |
| Logo, sermon series look | `series` | 3 | 10 |
| Brochure or booklet | `booklet` | 5 | 20 |
| Five or more choices picked | `big`, as well as the others | 6 | 25 |

- A change is always `event`, whatever is picked. A template takes the same time as its piece.
- Old answers with a `size` keep that size. With neither, `event`, as today.
- The note about time shows once a piece is picked (today it waits for `size`, `how-early.tsx:10`).
- Settings keep their keys and numbers; only the names change **(proposed)**: `event` "Most designs", `series` "A logo or a sermon series", `shirts` "Shirts or giveaways", `booklet` "A brochure or booklet", `big` "Five or more kinds of things, like Easter or VBS".

## What the design brief says (`fillBrief`)
- **Description** starts with what to make: "Make: Calendar or schedule". "Something else" uses the person's own words instead.
- For a template the next line is plain: "This is a template we fill in ourselves. We need one we can edit in Canva, not only a finished file." Then "Who fills it in: Office". For Not sure: "We need one we can edit. We are not sure yet in which program." The team's form has no Canva file type, so it is said in words; do not add one to `FILE_TYPES`.
- For a change: "This is a change to one we have."
- Then `about`, the look, the size and why that day, as today. "You choose" reads "The look: you choose".
- **Content**: `words` for new. For a template "What changes, and what stays: …" from `varies`. For a change "What should change: …" from `fix`. With none, what, when and where, as today.
- **Sizes**: slides 1920x1080, social 1080x1080 square, as today. Any other size is never guessed, the sign-up picture's included.
- **Print bleeds** and `.pdf`: flyer, sign, calendar or brochure is picked. `.jpg`: anything else is picked, or nothing.
- A brief someone has already edited is not rewritten.

## Places that wait for the design (`waitsForDesign`)
Slides hold the slide places, social holds social, something else holds both (as "Not sure" does today), the rest hold none (as "A logo" and "Something printed" do today). Asked with old answers, or with none at all, it answers as today. `addDesignToItem` makes a request with neither, so none must still mean both.

## Requests from before
Nobody's answer may be lost or change its meaning.
- A request's answers are old when they have no `pieces` and have any of `size`, `made`, `used` or `seen`. They are asked, checked, shown and dated by the old questions, with the old labels.
- "Change it" on such a request opens the old questions and saves them. It never asks for `pieces`.
- A form that was open during the release sends old answers and is taken the same way.
- Everything else gets the new questions. A new request is never refused for an old question.
- `links` stays as it is (22.13).

## Data
`answers` is jsonb (`data/communications/schema.ts`), and no SQL reads inside it, so new keys need no migration. Nothing stored is rewritten. If the build finds a reason for one, HQ gives the number.

## Where it goes
- First, in a commit of its own that changes nothing: move the design questions out of `data/communications/request.ts` (243 lines) into a file of their own, so it stays under 300.
- `questionsFor(need, when)` must see the answers, because what is asked now depends on them. It has three callers: `cleanAnswers`, `told` and `ask-form.tsx`. Keep one rule for what is asked, used by all three.
- Also: `design.ts` (211 lines; if the brief outgrows it, the brief is a job of its own), `ask-question.tsx`, `how-early.tsx`, `attach/form-spots.tsx`, `app/(staff)/settings/communications/deadlines.tsx`.
- Looked for and reused: the `Ask` pills, `SpotEditor`, `DeadlineKind`. Nothing new is needed in `components/`.

## Tests
New, in the integration tests beside the ones there:
1. Each of new, change and template asks its own questions and no others, and refuses each required one left empty with its own words.
2. Answers to questions not asked are dropped. No `make` is kept as `new`.
3. Time: every piece alone; a brochure with slides takes the brochure's; five picked is `big`; a change of a brochure is `event`; with Settings changed so `series` is longer than `booklet`, the longest wins.
4. The brief for the calendar template, whole. Also a change, a new slide and social picture, "Something else", and "You choose".
5. Places: slides, social, something else, a logo, and no answers.
6. Old answers: the same brief, dates and places as before the change; changed and saved with nothing lost; an old form sent after the release.

There today and must follow the new form (rewrite what they pick; keep what they prove, and keep the old-answer cases as test 6): `communication-requests-one.test.ts`, `communications-notice.test.ts`, `communications-design-dates.test.ts`, and check the setups `communication-requests-setup.ts`, `communications-design-setup.ts`, `communications-calendar-setup.ts`, `fixtures/attachments.ts`, `menu-counts.test.ts`. Browser: `communication-requests.spec.ts`, `communication-attachments.spec.ts`, `communications-design.spec.ts`, and `communications.spec.ts`, which also uses the names in Settings.

Browser, new: the calendar template from start to brief, on a phone and a computer: no sideways scroll, accessibility check, light and dark pictures. Another for a change with a link: it shows once on the form, on the request and in the brief.

## Not in it
Printing (how many, which paper), writing help from AI, other parts of the form, meeting with a designer, and sending anything to the design team from here.
