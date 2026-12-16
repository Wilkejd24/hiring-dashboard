# Visual redesign: diagnosis and three directions

Sally (UX), 2026-12-16. Docs only: no app code changes until the hiring manager picks a direction.

The hiring manager said: "I still don't like the user interface. It still feels clunky ... It doesn't look clean and modern like BambooHR or other apps." Epic 7 fixed the structure (Needs you home, profile tabs, compact header, sans-only type). This is about the look and feel.

## What's in this folder

| Path | What |
| --- | --- |
| `current/` | 30 screenshots of the app as it is on `main` (226ea11), laptop 1280 wide and iPhone 390 wide. Made-up seed data only. |
| `mockups/redesign.html` | One HTML/CSS mockup with three directions. Open with `?d=a\|b\|c&s=needs\|role\|profile`. |
| `directions/<direction>/` | Screenshots of each direction: Needs you, a role's candidate list, a candidate profile, laptop and phone. |
| `tools/` | The made-up seed and the capture scripts, so the screenshots can be taken again. |

Screens captured in `current/` (each `-laptop.jpg` and `-phone.jpg`): `01-sign-in`, `02-needs-you`, `03-roles`, `04-role-page`, `05-profile-overview`, `06-profile-application`, `07-profile-activity`, `08-move-dialog`, `09-decline-dialog`, `10-hire-dialog`, `11-settings`, `12-hired-profile`, `13-apply-page`, `14-jobs-list`, `15-welcome`.

Seed: 4 roles (Youth Pastor open with 12 candidates at every stage, Worship Director open with 5, Office Administrator with one hire, Children's Ministry Coordinator draft), plus notes, ratings, a writeup, committee feedback, a vote and a welcome page. All names and emails are invented.

## 1. Diagnosis: why it looks dated and clunky

The short version: **the app is styled like a printed brand sheet, not like software.** The cream page, tan borders and shouting uppercase titles come straight from the print guide. There is no icon set, no elevation, no spacing scale and no component system, so every screen is built from the same outlined boxes and outlined pills, and nothing stands out.

### 1.1 Across every screen

| Area | What's wrong | Where to see it |
| --- | --- | --- |
| **Colour** | The Porcelain `#F7F2EB` page plus Alabaster-tan borders (`#cfc4ad` is hard-coded 23 times) gives everything a parchment tint. White cards barely separate from the page. Terracotta is used for primary buttons, the active tab, "Top candidate", the user's avatar area and warning chips, so it no longer means "act here". Status colours are all brown-on-beige variants and hard to tell apart. | `02-needs-you`, `04-role-page` |
| **Type scale** | Eight sizes in use (12, 13, 14, 15, 16, 18, 20, 30 px), with `text-sm` and `text-base` mixed inside the same card. The 30px **Black uppercase** H1 on every page, and on candidate names, reads like a poster. It competes with the content, and on the settings page it is the third title in a row ("Settings" eyebrow, tabs, "MESSAGE TEMPLATES"). | `05-profile-overview`, `11-settings` |
| **Spacing rhythm** | No scale. Padding values 2, 4, 6, 8, 10, 12, 14, 16, 20 px all appear (`px-3`, `px-3.5`, `px-4`, `py-1.5`, `py-2`, `py-2.5`, `p-5`…). Gaps between cards, sections and headings differ page to page, so nothing lines up. | all |
| **Borders and boxes** | Every element is a bordered box: cards, buttons, chips, inputs, even the user's name in the header. Borders do the job shadows and whitespace should do, so the page feels heavy. | `04-role-page`, `05-profile-overview` |
| **Buttons** | Secondary buttons are white with a dark 1px border, and many appear per screen ("Open profile" on every Needs-you row, "Edit / Retire" on every template). Three heights (36, 40, 44 px), three radii (`rounded`, `-md`, `-lg`). Text links styled as underlined body text sit next to boxed buttons that do the same kind of thing. | `02-needs-you`, `11-settings` |
| **Badges** | Every badge is an outlined pill in a slightly different brown. "Not opened" sits on nine rows of the same table. Warnings use a text `⚠` glyph. Too many badges, too little contrast between kinds. | `04-role-page` |
| **Navigation** | A plain text bar: a small unbranded "Hiring dashboard" label, three text links with no clear active state, a beige search box with a `⌕` glyph, and the user's name as a boxed button with a `▾` glyph. No logo mark, no counts, no icons. On the phone a `☰` and `⌕` box. | every staff page |
| **Icons** | None. Text glyphs stand in for icons: `▾ ⋯ ⌕ ☰ ⚠ + ↕ ↓ ›`. This, more than anything, is what makes it look home-made. | all |
| **Tables** | A `↕` on every column header, bold brown names, a 44px checkbox column, no row hover, stage names wrapping to two lines, dates wrapping on the phone. "Columns ▾" sits alone on its own row. | `04-role-page`, `03-roles` |
| **Forms** | Native `<select>` for rating and background check, native file inputs ("Choose File / No file chosen"), labels in brown semibold, inputs with a grey-green border. | `05-profile-overview`, `13-apply-page` |
| **Empty states** | Plain grey text in a full card ("No documents yet.", "No writeup yet."), no icon, no next step. | `05-profile-overview` (Priya) |
| **Motion** | None: dialogs pop in, menus snap, no hover feedback on rows. | — |
| **People** | Candidates are names in text. No avatar or initials anywhere, so lists of people look like lists of strings. | all lists |

### 1.2 Screen by screen

- **Sign-in (`01`)**: a left-aligned column floating in an empty cream page; the title, "Sign in" and the label all fight for first place. No logo mark, no card.
- **Needs you (`02`)**: one boxed "Open profile" button per row (the row should be the link). The reason badge is small and pale under the name, so the reason, the most useful thing on the page, is the least visible. No totals at the top.
- **Roles (`03`)**: two tables with different column widths (Open and Draft do not line up), a "Flags" column that is mostly empty, and counts written as bordered pills.
- **Role page (`04`)**: title, two badges, three tabs, a filter button, a chip, two buttons and a lonely "Columns" button stack up before the first candidate. Nine "Not opened" pills drown the real signals. On the phone the row text is large and the chips wrap into a column.
- **Profile (`05–07`, `12`)**: the header card has six rows of mixed chips, links and boxed buttons (reason chip + underlined "Message", reason chip + boxed "Move to Consistory vote…", stage strip of beige pills, pager, native rating select, "Add a note"). There is no single clear next action. On the phone the `⋯` button sits alone on a line. *(Corrected 2026-12-16: the sticky Move / Message / Note bar seemed to cover the first card, but that was an artefact of the full-page screenshot. In a real 390×844 viewport the bar sits at the bottom and the last card scrolls clear of it. Story 10.5 still guards this once the bottom tab bar is added.)*
- **Move, Decline, Hire dialogs (`08–10`)**: fine structurally, but the textarea's 3px dark focus ring is heavier than the dialog itself, and Cancel is an underlined link next to a filled button.
- **Settings (`11`)**: three titles before content; every template row repeats two boxed buttons.
- **Apply (`13`) and jobs (`14`)**: the cleanest screens already. Native file inputs and the assessment list styled like inputs let it down.
- **Welcome (`15`)**: pleasant; only the uppercase "WELCOME, FIONA" and the doubled "Welcome" eyebrow feel off.

### 1.3 Is DESIGN.md part of the problem?

**Yes.** `docs/brand/DESIGN.md` is a faithful copy of the church's print brand guide, applied literally to an app:

- It makes Porcelain the page background and Alabaster the border colour. That is right for print and the website, and it is what gives the app its parchment look.
- It keeps the 30px Black uppercase H1 as "the brand anchor" on every page.
- It defines colours and type, but **no spacing scale, radius, shadow or elevation, no icon set and no components** (button, input, card, table, badge, dialog, navigation). Each story has therefore picked its own values, which is why there are eight type sizes and fifteen hard-coded hex colours.

The brand is not the problem. The church's colours (Terracotta, Charcoal, Espresso, Seafoam, Sage) work well in a modern app when they are used as accents on a neutral base. Step 3 turns DESIGN.md into a real design system: brand as accent, neutral UI greys, a 4px spacing scale, three radii, two shadows, a type scale of five sizes, one icon set and the seven components.

## 2. Three directions

All three keep every screen's structure and behaviour from Epic 7. Only the look changes. All three:

- drop the uppercase Black H1 for **sentence-case bold titles** (24px), keeping the brand voice in the logo mark and accent colour;
- add **one icon set** (simple line icons, e.g. Lucide, MIT licensed) and **initials avatars** for people;
- use **soft filled status chips** with distinct hues (blue New, amber No reply, terracotta Next step, red Not told or Check pending, green Recommended / Open);
- make the **row the link** (no "Open profile" buttons), with a chevron and hover;
- turn the profile's six header rows into **one header line + a stage stepper + one "Needs you" callout** that says what to do;
- fix the phone action bar so it never covers content, and add a **bottom tab bar** on the phone.

### A. Clear sidebar (closest to BambooHR) — recommended

![A Needs you](directions/a-clear-sidebar/1-needs-you-laptop.png)

A white left sidebar with the church's shield mark, Needs you (with a count), Roles, Settings and the open roles as shortcuts; the user at the bottom. A soft warm-grey page (`#F5F4F2`, not cream), white cards with a 12px radius, a hairline border and a whisper of shadow, generous whitespace. Terracotta stays the friendly accent, but only for the primary action, the active nav item and focus. Needs you opens with four totals (New, No reply, Next step, Not told) and lists people with avatars, reason chips and one action. The candidate list is a clean table with avatar + name + email, a segmented Active / Needs you / Declined / All filter and a row hover. The profile has an avatar header with contact icons, one primary "Move to Consistory vote →" button, a stage stepper and a Needs-you callout above the tabs. On the phone: a bottom tab bar and a single "Move on" bar.

- Laptop: `directions/a-clear-sidebar/1-needs-you-laptop.png`, `directions/a-clear-sidebar/2-role-candidates-laptop.png`, `directions/a-clear-sidebar/3-candidate-profile-laptop.png`
- Phone: the same names with `-phone.png`

### B. Quiet workspace (neutral, dense, Linear/Notion-like)

![B candidate list](directions/b-quiet-workspace/2-role-candidates-laptop.png)

White everywhere, hairline borders, no shadows, 13.5px text and tighter rows: it fits the most on a laptop screen. A light grey sidebar with search at the top and each role listed with a status dot. The primary button is Charcoal, not Terracotta; the brand appears only in the shield mark, stage dots and focus ring. Chips are outlined with a small coloured dot. The profile puts the candidate's details in a "Properties" panel on the right (stage, rating, contact, background check, votes) and keeps the resume and notes in the main column, like an issue tracker. It looks the most "software", and the least like the church.

- Laptop: `directions/b-quiet-workspace/1-needs-you-laptop.png`, `directions/b-quiet-workspace/2-role-candidates-laptop.png`, `directions/b-quiet-workspace/3-candidate-profile-laptop.png`
- Phone: the same names with `-phone.png`

### C. Warm modern (brand-forward, top bar)

![C Needs you](directions/c-warm-modern/1-needs-you-laptop.png)

Keeps today's top navigation but as a Charcoal bar with the shield mark and a Terracotta underline on the active item. Each page opens with a soft warm "hero" band carrying the brand's "+" cross pattern; the page stays a lighter Porcelain (`#FAF7F2`). Cards have no borders, a 16px radius and a soft shadow; buttons are 40px tall. Needs you greets the user ("Good morning, Hannah · 9 people need you today") and shows each candidate as a card with its action as a filled button. It is the most "church" of the three and the friendliest, but it is less dense, and a card grid scans more slowly than a list when there are many candidates.

- Laptop: `directions/c-warm-modern/1-needs-you-laptop.png`, `directions/c-warm-modern/2-role-candidates-laptop.png`, `directions/c-warm-modern/3-candidate-profile-laptop.png`
- Phone: the same names with `-phone.png`

## 3. Recommendation

**A, Clear sidebar.** It is what the hiring manager asked for ("clean and modern like BambooHR"), it keeps the church's warmth through the Terracotta accent and shield mark without the parchment look, and a left sidebar gives room to grow (open roles as shortcuts, Settings) without crowding a top bar. It is also the cheapest to build well: most of the change is in shared pieces (layout shell, button, chip, card, table, tabs, dialog), so screen stories after that are small.

Borrow two things from the others if the hiring manager likes them: C's greeting line on Needs you ("Good morning, Hannah"), and B's Properties-style right column on a wide laptop.

## 4. Questions for the hiring manager

1. **Which direction: A, B or C?** *Recommended: A, Clear sidebar.*
2. **Can page titles drop the all-caps Black style?** It is the brand's print headline, but in the app it shouts. *Recommended: yes, sentence-case bold titles everywhere in the staff app. Keep the uppercase brand headline only on the public jobs page title, if anywhere.*
3. **Page background: warm grey or keep the cream?** *Recommended: a warm grey (`#F5F4F2`) in the staff app, so white cards stand out; keep Porcelain cream on the public jobs, apply and welcome pages, where the brand matters more than density.*

## 5. After the pick (step 3, not started)

1. Rewrite `docs/brand/DESIGN.md` as a design system: tokens for colour (brand + neutral + status), spacing (4px scale), radius, shadow and a five-step type scale; then components: button, input, card, table, badge, dialog, navigation; plus icons and avatars.
2. Plan the rollout as small stories: tokens and icon set first, then the shell (sidebar, top bar, phone tab bar), then shared components (button, chip, card, table, tabs, dialog, form fields), then screen by screen (Needs you, Roles, role page, profile, dialogs, settings, public pages). Each story keeps behaviour and tests passing; e2e locators use roles and labels, so a restyle should not break them, but each story runs the full e2e suite.
3. The parallel performance work (loading states) only adds skeletons and spinners; the new card and table components will give them a style to use.
