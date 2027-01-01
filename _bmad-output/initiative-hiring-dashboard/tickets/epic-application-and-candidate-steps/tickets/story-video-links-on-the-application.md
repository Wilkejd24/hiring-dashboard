# Story: Ask for video links on the application

Hiring manager, 2027-01-01: "We need the ability to ask for links to videos for certain roles. A pastor may need to submit teaching examples. A worship director needs to submit videos of them leading worship, etc." Then: "This would be part of the application process."

## Today
A role can have its own short questions on the application form (`formQuestions`), answered in words only. The "Intro video" step takes one link, on the applicant's own page after they apply. It stays as it is.

## Requirements
**Setting it up (role setup, Application form questions)**
1. Beside "+ Add form question", a button "+ Ask for videos". It adds a question of its own kind: what to ask for (starts as "Links to videos of you", to be changed, such as "Videos of you teaching"), help text, **How many at most** (1 to 5, starts at 3) and **Required** (at least one). It counts toward the same limit of questions, and is ordered and removed like the others. A role can have more than one.
2. A role that never uses it looks and works exactly as before.

**Applying**
3. The applicant sees the words and help, and one row: a link box and "What is this?" (optional, 200 characters, like "Sunday sermon, March 2026"). "+ Add another video" adds a row up to the most allowed; a row can be taken off. Under it: "A share link that starts with https://, such as YouTube, Vimeo or Google Drive. Make sure anyone with the link can watch."
4. The rules for a link are the ones in `checkIntroVideo` (https, no spaces, no name or password in it, length), shared, not copied. Empty rows are ignored; a note without a link asks for the link. The same link twice is kept once. Each message sits by its own row, and the error summary at the top goes to it.
5. What was typed survives an error, a failed send and anything else the form already survives. It works by keyboard, by screen reader and at 320px.
6. The server decides, by the same function as the form. A question that isn't on the role's form is ignored, as today.

**Reading it**
7. Wherever a candidate's form answers show, the videos show as a list: the note if there is one (or "Video 1"), the site's name, opening in a new tab with `noopener noreferrer`. Find every such place before starting (candidate page, Review, Compare, reviewers' share links, exports and prints, the applicant's own page if it shows answers, search, anything given to an AI) and say in the PR what each does. Nothing is embedded, fetched or previewed from the video's site (decision D10).
8. Staff who may see the form answers see the links. So do people with a review link, for the candidates picked on it (hiring manager, 2027-01-01: "Show videos to reviewers"): the question that asked and its links, never an answer in words, and not the "Intro video" step. Nobody else does. An AI never gets them.

## How
- The setup definition and the answers are stored as JSON: no migration. Add an optional `kind: "videos"` and the most allowed to the form question; a question without a kind is the words question it is today, and is stored exactly as now. `sameDefinition` must not see a difference in an unchanged role.
- Keep `answer` a readable text of the links, so anything that only knows text still says something true, and put the links beside it.
- Applications already received keep their answers. One begun before a change to the form behaves as today.
- Files near 300 lines are split first, in commits that change nothing.

## Tests
Setup saves, reorders and removes it; a role without it is unchanged, byte for byte in what is stored; required with none, a bad link in row 2, six links sent by hand, `javascript:` and `http:`, a note without a link, a repeat; each place in 7; a reviewer without access to answers. One browser test: set up "Videos of you teaching", apply on a phone with two links and one mistake, read them on the candidate's page and in Review. Accessibility checks on both forms.
