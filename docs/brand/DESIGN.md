# Christ Community Church: brand and app design system

This file has two parts.

- **Part 1, Church brand:** taken from the church's brand guide,
  [`CCC-Brand-Refresh.pdf`](./CCC-Brand-Refresh.pdf) (22 pages). When Part 1 and the PDF
  disagree, the PDF wins.
- **Part 2, App design system:** the tokens and components of the hiring dashboard. It
  uses the brand as an accent on a neutral base and overrides Part 1 inside the app.

# Part 1: Church brand
## Feel

The brand is warm, earthy and grounded. It pairs dark charcoal and espresso with
terracotta accents on cream backgrounds. It uses bold uppercase sans headlines with
an elegant serif as the second voice. Small monospace labels carry a "spec sheet"
detail. Photography is black and white with terracotta overlays.

## Colors

### Primary brand colors

| Token | Name | Hex | RGB | Role |
|---|---|---|---|---|
| `--ccc-charcoal` | Charcoal | `#302F2E` | 48 47 46 | Primary: text, dark surfaces |
| `--ccc-espresso` | Espresso | `#5F483D` | 95 72 61 | Primary: secondary dark |
| `--ccc-terracotta` | Terracotta | `#BF6F42` | 191 111 66 | Primary: accent, logo mark, calls to action |
| `--ccc-seafoam` | Seafoam | `#93A8A6` | 147 168 166 | Secondary: cool accent |
| `--ccc-alabaster` | Alabaster | `#EBE0C9` | 235 224 201 | Secondary: warm surface, borders |
| `--ccc-porcelain` | Porcelain | `#F7F2EB` | 247 242 235 | Primary: page background |

The guide gives every color in tints from 100% down to 5%. Build tints by mixing
with white, for example `color-mix(in srgb, var(--ccc-terracotta) 20%, white)`.

### Expanded palette

These colors are mainly for charts and status colors.

| Token | Hex | Suggested use |
|---|---|---|
| `--ccc-clay` | `#B26757` | Warm red: error or rejected |
| `--ccc-sage` | `#607962` | Green: success or hired |
| `--ccc-pistachio` | `#CBCC96` | Light green |
| `--ccc-wheat` | `#CCB587` | Gold: warning or pending |

Every color is defined in CMYK too. See page 13 of the PDF for print use.

### Contrast notes for the user interface

- Body text in Charcoal on Porcelain or Alabaster passes WCAG AA comfortably.
- Terracotta `#BF6F42` on Porcelain is about 3.4:1. Use it for large text, icons,
  borders and fills, not small body text. White text on Terracotta is about 3.8:1,
  which fails WCAG AA for normal-size text (large text means 18.66px bold or 24px).
  Charcoal on Terracotta is no better, at about 3.5:1. In the app, button fills use the
  darker `--accent` `#A65A31` (5.1:1 with white); see Part 2.
- Charcoal on Porcelain is about 12:1.
- Seafoam and the light palette colors are for fills and backgrounds, not text.

## Typography

> **App:** the hiring dashboard does not follow this table. See
> [Part 2](#part-2-app-design-system-hiring-dashboard), which overrides it.
> This table stays the church brand for print, the website and other materials.

| Role | Font | Style |
|---|---|---|
| Header one | SF Pro Display | Black, uppercase |
| Header two | Instrument Serif | Regular, mixed case |
| Header three | SF Pro Display | Regular (mixed case) or Black (uppercase) |
| Header four, labels and eyebrows | Roboto Mono | Uppercase, wide letter spacing |
| Body | SF Pro Text | Regular |

The typefaces page (page 10) lists **DM Serif** as the secondary typeface. The header
samples on page 11 use **Instrument Serif**. This repository uses Instrument Serif
because those are the files provided. Confirm with the brand owner.

### Font files

- `fonts/InstrumentSerif-Regular.ttf` and `fonts/InstrumentSerif-Italic.ttf`
  (SIL Open Font License)
- `fonts/RobotoMono-VariableFont_wght.ttf` and its italic (Apache 2.0, weights 100–700)
- **SF Pro is not in this repository.** Apple's license allows SF Pro only for
  mockups of Apple-platform interfaces and does not allow redistributing it. On the
  web, use the system font stack below. Apple devices render it as SF Pro, and other
  devices fall back to their native sans.

```css
@font-face { font-family: "Instrument Serif"; src: url("fonts/InstrumentSerif-Regular.ttf") format("truetype"); font-weight: 400; font-style: normal; font-display: swap; }
@font-face { font-family: "Instrument Serif"; src: url("fonts/InstrumentSerif-Italic.ttf") format("truetype"); font-weight: 400; font-style: italic; font-display: swap; }
@font-face { font-family: "Roboto Mono"; src: url("fonts/RobotoMono-VariableFont_wght.ttf") format("truetype"); font-weight: 100 700; font-style: normal; font-display: swap; }
@font-face { font-family: "Roboto Mono"; src: url("fonts/RobotoMono-Italic-VariableFont_wght.ttf") format("truetype"); font-weight: 100 700; font-style: italic; font-display: swap; }

:root {
  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-serif: "Instrument Serif", "DM Serif Text", Georgia, serif;
  --font-mono: "Roboto Mono", ui-monospace, SFMono-Regular, Menlo, monospace;

  --ccc-charcoal: #302F2E;
  --ccc-espresso: #5F483D;
  --ccc-terracotta: #BF6F42;
  --ccc-seafoam: #93A8A6;
  --ccc-alabaster: #EBE0C9;
  --ccc-porcelain: #F7F2EB;
  --ccc-clay: #B26757;
  --ccc-sage: #607962;
  --ccc-pistachio: #CBCC96;
  --ccc-wheat: #CCB587;
}

h1 { font-family: var(--font-sans); font-weight: 900; text-transform: uppercase; letter-spacing: -0.01em; }
h2 { font-family: var(--font-serif); font-weight: 400; }
h3 { font-family: var(--font-sans); font-weight: 400; }
h4, .eyebrow { font-family: var(--font-mono); text-transform: uppercase; letter-spacing: 0.2em; font-size: 0.75rem; }
body { font-family: var(--font-sans); color: var(--ccc-charcoal); background: var(--ccc-porcelain); }
```

## Logos

Logo variants are on pages 5 to 8 of the PDF. **Vector logo files (SVG or PDF) still
need to be added to `logos/`.**

- **Primary logo:** the symbol plus "CHRIST / COMMUNITY / CHURCH" stacked. Keep at
  least 0.5" (100px) of clear space on all sides.
- **Wordmark:** the symbol plus "CHRIST COMMUNITY CHURCH" on one line. Keep at least
  0.25" (50px) of clear space. This is the best fit for an app header.
- **Symbol:** a rounded drop shape with one square corner (top right) and a cross cut out of it.
  In the app: `ChurchMark` (`components/icons/church-mark.tsx`), Terracotta on the surface, no tile behind it. Keep at least 0.5" (100px) of
  clear space. It may bleed off the outer edges of a page. Use it for the favicon and
  app icon of the public pages.
- **Staff portal icon** (story 19.20): the symbol, unchanged, on a clipboard over Terracotta. Files in
  `public/staff-app/`, in the app `StaffIcon` (`components/icons/staff-icon.tsx`). Staff pages and sign-in only, never
  on public pages, applicants' pages or emails. On a phone its name is **CCC Staff**. It has its own colors in light and
  dark, and a thin ring (`--mark-ring`) on a module's color.
- **Inverse:** two-toned (Terracotta symbol, white type) or single-color white, for
  dark surfaces.

## Patterns and textures

- **Primary pattern:** a grid of small "+" crosses, in Terracotta on light or white
  on dark. Use it lightly, for example in empty states or a sidebar background.
- **Secondary pattern:** tiled shield shapes, tone on tone.
- **Texture:** digital noise and scratch overlays on dark photos. Use them for
  marketing, not data views.

# Part 2: App design system (hiring dashboard)

Decided by the hiring manager on 2026-12-16: direction **A, Clear sidebar**, with C's
greeting line on Needs you and B's Properties column on wide screens. Source:
[`ux-redesign-review.md`](../../_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md),
mockup [`redesign.html?d=a`](../../_bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html).

**This part overrides Part 1 for the app.** Part 1 stays the church brand for print, the
website and other materials. The earlier "App typography (staff app)" and "Interactive
states" sections (2026-12-14) are replaced by this part; their rules that still hold
(sans only, no italic, nothing under 12px, tabular numbers, every control looks
clickable, visible focus) are restated here.

## Principles

1. **Neutral base, brand as accent.** Warm grey page, white surfaces, Charcoal text.
   The module's color ("Module colors") fills the frame around a module's pages and marks the
   one primary action, the active place and focus. Nothing else in the page.
2. **Whitespace and elevation, not borders.** Cards have a hairline and a faint shadow.
   No dark outlines on secondary buttons, chips or inputs.
3. **One icon set.** Lucide line icons (`lucide-react`, ISC licence), 16–20px (stroke: "Icons"). Home,
   Settings and the modules have solid logos of our own ("Module logos").
   No text glyphs as icons (`▾ ⋯ ⌕ ☰ ⚠ ↕ ↓ › +`).
4. **People have faces.** Every candidate and user shows an initials avatar.
5. **The row is the link.** A list row opens its record; a chevron and hover say so.
   At most one button per row, for the row's one action.
6. **One primary action per screen region.** Everything else is secondary or ghost.

## Surfaces

| Surface | Background | Used on |
|---|---|---|
| Staff app | `--bg` `#F5F4F2` (warm grey) | every page under `app/(staff)` |
| Public pages | Porcelain `#F7F2EB` | sign-in, jobs, apply, `/my` (applicant and welcome), the committee review link |

The public pages keep the uppercase Black brand headline on the **jobs page titles
only** (class `.brand-headline`). Every other title in the app is sentence case.

### Public careers pages

`/jobs`, a role's page and its application page **follow the church website's redesigned
pages** ([About](https://www.ccconbell.com/about), [Serve](https://www.ccconbell.com/serve)),
not the tokens below. A people photo banner (no footer: these pages have none), then
full-width bands: Porcelain `#F7F2EB`, sand `#EBE0C9`, Espresso `#5F483D`, and green
`#526753` for the closing band. Everything is left-aligned. Headings are self-hosted Inter
900 in capitals; card and list titles are Inter 700 to 800. Instrument Serif is for the one
`.church-metric` line, never a heading. Buttons are sand with charcoal text
(`.church-button`), leaf-shaped photos are `.church-leaf`, links are `#955733`. The words
and photos are the church's own, so change them here when the church changes its site. All
of it is scoped to `.church` (`app/(apply)/jobs/church.css`). **Staff pages, `/my` and the website embed
don't change.**

## Tokens

All tokens are CSS custom properties in `app/globals.css`, exposed to Tailwind through
`@theme inline`. Components use tokens, never a hex value in a class name.

### Colour

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F5F4F2` | staff page background |
| `--bg-public` | `#F7F2EB` (Porcelain) | public page background |
| `--surface` | `#FFFFFF` | cards, sidebar, top bar, dialogs, inputs |
| `--surface-subtle` | `#FAF9F7` | table header, hovered row, inset panels |
| `--surface-sunken` | `#EFEDEA` | segmented-control track, skeletons |
| `--border` | `#E6E3DF` | card and input hairline |
| `--border-strong` | `#D4D0CA` | secondary button border, checkbox |
| `--divider` | `#EEECE8` | rows and sections inside a card |
| `--text` | `#24221F` | body and titles (15.9:1 on white) |
| `--text-muted` | `#6B6762` | secondary text, labels, column headers (5.6:1 on white, 5.1:1 on `--bg`) |
| `--text-faint` | `#A9A49D` | **icons and chevrons only, never text** |
| `--brand` | `#BF6F42` (Terracotta) | focus ring, active underline; in the staff app it is the module's accent |
| `--accent` | `#A65A31` | primary button fill, links (5.1:1 with white) |
| `--accent-hover` | `#8F4D2A` | primary hover |
| `--accent-soft` | `#FBEEE5` | active nav item, selected tab pill |
| `--accent-soft-text` | `#9A5128` | text on `--accent-soft` (5.2:1) |

The `--accent*` and `--brand` values above are the defaults that public pages keep. In the
staff app they follow the module.

### Module colors

Approved 2026-12-24 (stories 19.5 and 19.6,
[drawing](../../_bmad-output/initiative-hiring-dashboard/ux-portal-2026-12/proposed-colors-a.jpg)).
The table lives in `components/appearance/module-colors.ts`.

| Module | Palette color | Frame fill / on it | `--accent` | `--accent-hover` | `--accent-soft` | `--accent-soft-text` |
|---|---|---|---|---|---|---|
| Receipts and mileage | Terracotta | `#A65A31` / white | `#A65A31` | `#8F4D2A` | `#FBEEE5` | `#8F4D2A` |
| Hiring | Seafoam, deepened | `#3F6663` / white | `#3F6663` | `#34544F` | `#E4ECEB` | `#34544F` |
| Onboarding | Wheat | `#CCB587` / `#302F2E` | `#80632A` | `#6B5222` | `#F6EFDD` | `#6B5222` |
| Communications | Espresso | `#5F483D` / white | `#5F483D` | `#4B3830` | `#EFE7E2` | `#5F483D` |
| Home, the Settings page, portal settings, account | Charcoal | none (white) | `#302F2E` | `#454443` | `#EFEDEA` | `#302F2E` |

- A page's section (`sectionOf` in `nav-items.ts`) sets the variables on the root element, so
  dialogs, menus and toasts have them too. `--brand` is the accent.
- **Inside a module the frame is filled**: the whole side menu down to the user menu on a
  laptop, and the top bar on a phone (with the module's icon and name). Components in the
  frame use `--frame-*`; popups opened from it use the ordinary variables and stay white.
- The open page is a white pill with the accent as its text (laptop). In the phone's bottom
  bar, which stays white, its icon sits on a pill in the fill.
- A module's settings pages are inside the module, so its frame is filled there too, unless the module is not in the
  person's menu (then the white frame). The phone's gear is marked on every settings page.
- Home, the Settings page, portal settings and one's own tasks keep the white frame; the open entry is a filled
  charcoal pill, and module icons keep their accent there.
- It also shows in primary buttons, links and the chosen tab.
- The portal's icon keeps its colors, with a thin light ring. Public pages and emails don't
  change. Status chips, avatars and charts whose colors carry a meaning keep their own
  colors. Sage and Clay stay free: they mean done and refused.
- Never color alone: the module's name and icon are always there, and the open entry is a shape.
- A new module names its colors in the table (a test checks 4.5:1 for text, 3:1 for focus
  and icons, and that none repeats).

**Status** (chip background / text, all at least 4.9:1):

| Status | Background | Text | Meaning |
|---|---|---|---|
| `info` | `#EAF0F7` | `#2F5C8A` | New, Not opened |
| `warning` | `#FBF0DC` | `#8A5A12` | No reply in N days, pending |
| `accent` | `#F8E9DF` | `#9A5128` | Next step waiting, Top candidate |
| `danger` | `#F8E5E1` | `#99402F` | Not told, Background check pending, Declined, errors |
| `success` | `#E5EFE6` | `#3B6440` | Open, Recommended, Cleared, Hired |
| `neutral` | `#F0EEEB` | `#55514C` | Draft, Filled, ratings other than Top candidate, flags |

Avatar tints rotate by a stable hash of the person's id through five pairs:
`#F6E6DB/#8A4A27`, `#E2EAE9/#3F5755`, `#E6ECE2/#44593F`, `#EFE8D8/#6B5A33`, `#EDE5E1/#5F483D`.

Chart series order is unchanged: Terracotta, Seafoam, Espresso, Wheat, Sage, Clay.

### Module logos

Approved 2026-12-24 (story 19.23,
[drawing](../../_bmad-output/initiative-hiring-dashboard/ux-module-logos-2026-12/module-logos-3-symbol-style.png), option 1).
Home, Settings and each module have a solid logo; the pages inside a module keep line icons. All of them are `LOGO` in
`components/icons/icons.tsx`, the one source for the menu, Home's rows, the phone's bars and the Settings page.

To draw the next one:

- **A thing people know**, not an abstract shape, and not one another module has. Don't use the church's symbol or its outline.
- **Drawn like the symbol:** one solid shape on a 24 by 24 grid, about 1 unit clear at the edges. True circles, straight bars
  with square ends, outer corners of radius 3 and, where the shape has corners, a square one at the top right.
- **Details are cut out**, not drawn on top: gaps of about 2 units, never under 1.5, so they stay open at 20px.
- **One path, `currentColor`**, no stroke, gradient or second tone. The color comes from the module's row in
  `module-colors.ts` and `dark-colors.ts`, whose tests hold it to 3:1 on every ground.
- **Sizes:** 20px in the menu and in rows, 22px in the phone's bars. Look at it at 20px first.
- **Always beside the name** (or in a button that has one), so it is `aria-hidden`.
- Add its path to `LOGO_PATHS`; a module without one fails typecheck and `tests/integration/module-logos.test.ts`.

### Dark mode

Approved 2026-12-24 (story 19.11,
[drawings](../../_bmad-output/initiative-hiring-dashboard/ux-dark-mode-2026-12/)). Staff pages only.
Light mode is the values above, unchanged. The dark values live in one place,
`components/appearance/dark-colors.ts`, and a test checks every pair: 4.5:1 for text, 3:1 for edges, icons
and focus.

- **The choice** is in the user menu, "Light or dark": Same as my device (the default), Light, Dark.
  It is kept in the cookie `appearance` on that browser. The server writes the colors into the first
  HTML, so nothing flashes.
- **Always light:** public job pages, sign-in, applicant, new hire and committee pages, the listing
  preview, printed pages, PDFs and emails.
- **Grounds** are warm charcoal, never black: page `#1C1917`, card `#282321`, line `#3D3632`; Receipts
  keeps a warmer set. Text is cream `#F2EBE2`. Cards stand out by being lighter than the page, not by shadow.
- **Modules** split into three jobs: a mid tone for buttons, a light tint for links, icons and the
  focus ring, and a deep fill for the frame. Onboarding's Wheat becomes a dark gold. The open page is a cream pill.
- **Chips** turn over: a deep ground with light text. The Spending wheel's dark slots are lifted.
- **Photos and PDF pages keep their own colors.**

Writing a screen so that it works in both:

- Use the variables (`bg-surface`, `text-text-muted`, `border-border-strong`, a chip). Never a hex value,
  `white` or `black`: `tests/integration/dark-colors.test.ts` fails on one.
- Text on `bg-accent` is `text-on-accent`, not `text-white`: on Home the dark button is cream.
- `text-accent` and `bg-accent` are different colors in dark mode, so don't use one to match the other.
- A dark bar over the page is `bg-inverse text-on-inverse`. A tint is `color-mix(in_srgb, <color> 12%, var(--tint))`.
- The palette names (`text-espresso`, `border-sage`, `bg-alabaster`…) adapt by themselves.
- A new variable needs its light value in `globals.css` and its dark one in `dark-colors.ts`.

### Spacing

A 4px scale. Use only these steps (Tailwind's defaults match):
`4 (1)`, `8 (2)`, `12 (3)`, `16 (4)`, `20 (5)`, `24 (6)`, `32 (8)`, `40 (10)`, `48 (12)`.

| Where | Value |
|---|---|
| Page padding | 32px laptop, 16px phone |
| Between page title and content | 20px |
| Between cards | 16px (lists), 20px (profile columns) |
| Card padding | 16px × 20px header, 16px × 20px body; 14px × 16px on phone |
| List row | 12px × 20px (16px sides on phone) |
| Inline gaps | 6px (chip groups), 8px (buttons), 12px (avatar to text) |

### Radius

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 6px | checkboxes, keyboard hints, small inner boxes |
| `--radius` | 8px | buttons, inputs, menu items, nav items |
| `--radius-lg` | 12px | cards, dialogs, menus, callouts |
| `--radius-full` | 999px | chips, avatars, counts |

### Shadow

| Token | Value | Use |
|---|---|---|
| `--shadow-card` | `0 1px 2px rgba(36,34,31,.04), 0 1px 1px rgba(36,34,31,.02)` | cards, segmented thumb |
| `--shadow-pop` | `0 8px 24px rgba(36,34,31,.12), 0 2px 6px rgba(36,34,31,.06)` | menus, dialogs, saved message |

### Type

One typeface: the system sans (`--font-sans`). Five sizes, plus the welcome and
jobs headline.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `--text-title` | 24px / 1.2, `-0.01em` | 700 | page title (h1), candidate name (h1) |
| `--text-heading` | 18px / 1.35 | 650 | section and dialog titles (h2) |
| `--text-subheading` | 15px / 1.4 | 650 | card titles (h3), role group titles |
| `--text-body` | 14px / 1.5 | 400 (600 for names) | body, table cells, buttons, inputs on laptop |
| `--text-small` | 12–13px / 1.4 | 500–600 | chips (12px 600), labels and column headers (13px 600 muted), timestamps |

- Inputs are **16px on phones** so iOS does not zoom.
- Stat numbers on Needs you: 24px 700, `tabular-nums`.
- Titles are sentence case. No `text-transform: uppercase` anywhere in the staff app.
  `.brand-headline` (900, uppercase, `-0.01em`, 30px) is allowed on the public jobs
  page titles only.
- No italic. No letter spacing above `0.01em`. Numbers use `tabular-nums`.
- Large amounts of money or miles (30px and up) use `.ui-amount`: `-0.03em`, `tabular-nums`. Titles keep `-0.01em`.

### Icons

`lucide-react`, imported one by one through `components/icons/icons.tsx` (the only file that
imports the package), so the set stays small and consistent. 16px in buttons and chips,
18px in navigation and list rows, 20px in empty states. Stroke 1.75 on public pages. In the staff portal the line is as heavy
as the bold words beside it (`base.css`): 2.4 up to 15px, 2.25 at 16px, 2.1 at 18–20px, 2 at
22–28px, 1.75 from 32px. Colour
`currentColor`. Decorative icons get `aria-hidden`; an icon-only button has an
`aria-label`.

| Meaning | Icon |
|---|---|
| Needs you | `Inbox` |
| Roles | `BriefcaseBusiness` |
| Settings | `Settings` |
| Search | `Search` |
| More | `Ellipsis` |
| Open / next | `ChevronRight` |
| Menu caret | `ChevronDown` |
| Previous / next candidate | `ChevronLeft`, `ChevronRight` |
| Move on | `ArrowRight` |
| Message | `Mail` |
| Note | `NotebookPen` |
| Add | `Plus` |
| Warning | `TriangleAlert` |
| Phone, date, email | `Phone`, `Calendar`, `Mail` |
| Download | `Download` |
| Filter / columns | `ListFilter`, `Columns3` |
| Done step | `Check` |
| Top candidate | `Star` |
| Link | `Link` |

### Motion

Soft: one press is one quiet change. What was there dissolves into what comes, in place.
Every time and easing has a name in `globals.css`. Use the names, never a number of your own.

| Name | Value | For |
|---|---|---|
| `--motion-quick` | 120ms | hover, words that change color |
| `--motion-leave` | 180ms | menus, and everything that goes |
| `--motion-move` | 220ms | dialogs, sheets, saved messages, rows that open |
| `--motion-page` | 260ms | a page, the menu and the bars |
| `--motion-ease` | `cubic-bezier(0.4, 0, 0.2, 1)` | all of them: slow to start and slow to stop |

| What | How |
|---|---|
| Hover on rows, nav items, buttons | background change |
| Entries of the white menu | the module's color fades in, nothing moves (story 19.25) |
| A new page (staff portal) | the old page stays up until the new one is there, then dissolves into it. Nothing rises or slides |
| Waiting for a page | the pressed entry takes its mark at once; there is no loading screen between pages |
| Parts that load later (Home) | fade in where they belong. What stands in for them is still for its first second |
| Another page or module in the menu | the menu and the bars dissolve from the old mark and color to the new |
| Menus | fade + 3px rise; fade out |
| The phone's + and the menu under the name | fade + scale from 0.94 (the menu 0.96) out of the button that opened it, and back to it (stories 19.27, 19.30) |
| Search | on a phone the field comes out of the top bar, fade + 6px, and lies over the page, which stays still. Enter changes the page like any other, and the field keeps the words |
| Dialogs | fade + scale from 0.985; a sheet on a phone comes up 14px. Both leave the same way |
| Saved message | fade + 6px rise; fade out |
| Rows that open (`details`) | have their height at once; their words fade in, where the browser can |

- **Nobody waits for motion.** Nothing runs longer than 260ms. The next page starts loading at
  the press. What dissolves is a picture: the new page under it can be pressed from its first moment.
- **Only `opacity` and `transform` move** (story 19.30). A phone does that without laying out or drawing the page again.
  Never animate a height, a padding, a clip or a size, and never many small things at once.
- Motion starts after the first drawing of what moves (`components/motion/when-drawn.ts`): a slow page may start late, but does not jerk.
- Only what is close to its button comes out of it. A button at the top with a sheet at the bottom does not.
- No bouncing, no sliding, no rows one after the other.
- `components/motion/motion.tsx` marks what comes and goes. A page, `Dialog`, `.ui-menu` and
  `.ui-toast` get this without any work. A picture never asks the server for a file again.
- Public job pages keep still: only their dialogs and hover changes ease, as before.

All motion is off under `prefers-reduced-motion: reduce`.

### Focus

`:focus-visible` gets a 2px `--brand` outline with a 2px offset on every control.
No control sets `outline: none` without replacing it.

## Components

Shared pieces live in `components/`, in folders by job (README.md, "Layout"). Class-string helpers (for links and buttons that must
stay `<a>` or `<button>`) live in `components/controls/styles.ts`, and behaviour that
pieces share has a file of its own: the dialog (`components/dialogs/dialog.tsx`), the
saved message (`components/display/saved-message.tsx`), the form messages
(`components/forms/form-messages.tsx`).

### Button

| Variant | Rest | Hover | Use |
|---|---|---|---|
| `primary` | `--accent` fill, white 600 text | `--accent-hover` | one per region: Add candidate, Move to …, Save, Send |
| `secondary` | `--surface`, 1px `--border-strong`, `--text` | `--surface-subtle` | Message, Note, Import CSV, Cancel in dialogs |
| `ghost` | transparent, `--text` | `--surface-sunken` | Edit, Add note, Download, in-card actions |
| `danger` | `#99402F` fill, white | `#7F3426` | Delete permanently, Decline (in its dialog) |
| `icon` | square `secondary` or `ghost` | as variant | More (`Ellipsis`), pager arrows |

Sizes: `md` 36px high, 14px text, 14px side padding (default); `sm` 30px, 13px, 10px;
on phones every button is at least 44px high. Radius `--radius`. Icon 16px, 6px gap.
Disabled: 50% opacity, `not-allowed`, no hover. A text link is `--accent`, 600, no
underline at rest, underline on hover.

### Input, select and textarea

36px high (40px on phone, 16px text), `--surface`, 1px `--border`, `--radius`,
12px side padding. Hover border `--border-strong`. Focus: border `--brand` plus the focus
ring. Error: border `#99402F` and the message below in `danger` text with a
`TriangleAlert` icon (no thick left rule). Label above: 13px 600 `--text`; hint below:
13px `--text-muted`. A native `<select>` keeps its semantics and gets
`appearance: none` with a `ChevronDown`. File inputs show a secondary "Choose file"
button and the file name.

### Card

`--surface`, 1px `--border`, `--radius-lg`, `--shadow-card`. Optional header row
(title `--text-subheading`, optional count chip, actions on the right as `ghost sm`
buttons) separated from the body by `--divider`. No card inside a card: inner groups use
`--divider` lines or `--surface-subtle` panels.

### Table and list row

Inside a card, full width. Header row: `--surface-subtle`, 12px 600 `--text-muted`,
sentence case, a sort caret (`ChevronDown`) only on the sorted column. Rows 12px × 16px,
`--divider` between, hover `--surface-subtle`. Names 600 `--text`, with an avatar
(32px) and a second line in 12px muted where useful. Dates and counts `tabular-nums`,
no wrapping. Checkbox 16px, `--radius-sm`. "Not opened" is a 7px `info` dot after the
name (with a visually hidden label), not a chip. On phones a row becomes a two-line
block: avatar + name + rating on line one, stage and reason chips on line two.

### Chip (badge)

22px high, `--radius-full`, 8px side padding, 12px 600, a status pair from the table
above. Optional 12px leading icon. Never outlined. At most three per row; more become
"+2".

### Avatar

Initials (first letters of the first two words), 32px in rows, 56px in the profile
header, 28px for the signed-in user. A tint pair from the avatar list. `aria-hidden`
when the name is next to it.

### Sidebar (laptop, 760px and wider)

232px, `--surface`, right hairline, full height and sticky. Top: the church symbol (`ChurchMark`, 28px) with "Hiring" and "Christ Community Church" under it.
Then nav items (logo 20px or line icon 18px, in a 20px column, + label, 8px × 10px, `--radius`, 600): Needs you (with a
count pill in `--accent`), Roles, Settings. Active item: `--accent-soft` background,
`--accent-soft-text`. Then "Open roles", up to five open roles with active counts as
shortcuts. At the bottom: the user (avatar, name, and "Portal admin" or their address) opening a menu with Sign out.

**Under the pointer (story 19.25).** On the white menu (Home and Settings) the entry under the pointer, or with
keyboard focus, fills with its module's color and its words, logo and number take that color's text. Home and
Settings use a softer charcoal than the open entry's (`--nav-plain-fill`). Dark mode adds a 1px cream edge
(`--nav-edge`). The open entry keeps its own look. Inside a module every entry only changes shade
(`--frame-hover`), as before. `moduleTint` in `module-colors.ts` gives a new module this from its color.

**Numbers (story 19.8).** What waits for the person, at the right end of an entry, or on the icon in the
bottom bar: a 20px round badge, 11px bold, "99+" over 99, nothing at zero. In the sidebar it takes the
entry's own two colors swapped, so it is as readable as the words on every fill. It is read out as
"Requests, 2 waiting", and arriving moves nothing.

### Top bar

64px, `--surface`, bottom hairline. Laptop: search field (420px, `Search` icon, `/`
hint) on the left, the page's primary action on the right where the page has one.
Phone: the church symbol on white (inside a module, the bar is filled with its color and
shows its icon and name), a search button, Settings (a 44px gear, for those who have
Settings) and the user's avatar (menu); 56px.

**Opened from its icon (story 19.21).** On a phone the portal then has no browser bar. The top bar reaches under
the status bar in its own color (`theme-color` follows it, light and dark) and comes before the test-data strip.
Every page that isn't in the bottom bar has a Back button first in the top bar (`ChevronLeft`, 44px); in a browser it
isn't shown. A file opens in a full-screen sheet with its name, Save or share, and Close, never in place of the page.
A bar or sheet of its own leaves room with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.

### Bottom tab bar (phone, below 760px)

Fixed, 64px plus the safe area, top hairline (logo 22px or line icon 20px over an 11px 600 label).
The open entry's icon sits on a pill in the module's fill (charcoal outside a module), its
label in `--text`. Outside a module: Home and the modules. Inside one: Home and its pages.
Hiring: Home, Today, Roles, Search. Onboarding: Home, New hires, Checklists, Good to know
(the outer bar for those who can't open the last two). Receipts: Home, Receipts, +,
Spending, Mileage, the + exactly in the middle. Communications: Home, This week, Calendar,
To do, Requests. Settings is not here: it is the gear in the top bar. A page's own sticky
action bar sits **above** it, and the page keeps bottom padding equal to both bars.

**Its ground** is `.ui-glass` (story 19.28): `--surface` at 75% (80% in dark) over a 30px blur of the page. Solid
`--surface` with reduced transparency (Safari doesn't tell a page about that), with more contrast, or without `backdrop-filter`. Labels that aren't open are halfway between
`--text-muted` and `--text`, so they read over anything. Only this bar is see-through; the top bar is solid.

### Tabs

Text tabs, 600, `--text-muted`; active `--text` with a 2px `--brand` underline; counts
as a small `neutral` pill. A list filter (Active / Needs you / Declined / All) is a
segmented control: `--surface-sunken` track, `--radius`, the selected segment white with
`--shadow-card` and `--accent-soft-text`. A segment's corners are the track's less the space
between them (8 − 2 = 6px), so both curves run side by side.

**Choosing a level** (a person's page, story 19.22) is the same control made of radio buttons, with the chosen
segment in `--accent` and `--on-accent` text: it is a choice that gets saved, not a view of a list. 32px high, 44px and
full width on a phone. The line under the module's name says what the chosen level gives.

### Stepper (candidate stage)

A horizontal row of the role's stages. Done: 20px `--accent` circle with a white `Check`
and the label in `--text`. Current: a 20px ring (5px `--accent` border) with a 600 label.
Later: a 1.5px `--border-strong` ring, muted label. Joined by 2px lines (`--accent` up to
the current stage, `--divider` after). On phones only the current stage's label shows.
It is read-only; Move stays the only way to change stage.

### Callout

`--radius-lg`, 1px border and a soft background in the status's colours (Needs you uses
`#FDF7F1` / `#F1DCCB` with a `--brand` `TriangleAlert`). A 600 title, then up to three
lines: a chip, one sentence, and an optional text-link action on the right. On phones
the sentence wraps under the chip.

### Dialog

Native `<dialog>` (unchanged behaviour), `--surface`, `--radius-lg`, `--shadow-pop`,
24px padding, 520px wide (860px wide variant). Title `--text-heading`. Actions at the
bottom right: secondary Cancel then primary (or danger) confirm, 8px apart. Backdrop
`rgba(36,34,31,.45)`. On phones a dialog is a bottom sheet: full width, top corners
`--radius-lg`, actions full width.

### Menu

`--surface`, `--radius-lg`, `--shadow-pop`, 4px padding. Items 36px (44px on phone),
`--radius`, hover `--surface-subtle`. A current item has a `Check`. Destructive items in
`danger` text below a divider.

### Stat tile (Needs you)

A card, 14px × 16px: the number (24px 700 tabular) over a chip and a short muted label.
Four across on a laptop, two across on a phone. A tile is a link to the filtered list.

### Empty state

Inside its card: a 20px muted icon, one line of `--text` saying what is missing, one
muted line saying what to do, and at most one secondary button. No full-card grey
sentence on its own.

### Saved message

Bottom centre, `--text` background, white 600 text, `--radius`, `--shadow-pop`,
4 seconds, announced politely (unchanged behaviour). On phones it sits above the tab
bar.

## Phone rules (below 760px)

Added 2026-12-22 after the hiring manager's phone review. Desktop is unaffected; use
`max-[759px]:` for each of these.

- **Lists of roles are large rows.** On Roles, each role is one row at least 76px high:
  the title at 18px, the counts under it, a chevron, and the whole row tappable (no
  column headers). On Needs you, a role card's header is the same kind of row and
  "View role" becomes the chevron.
- **Content before actions.** A page shows at most one primary button above its list,
  and it is short ("+ Add"). Every other page action moves into that page's `⋯` menu.
  On the role page the menu sits beside the title and holds View posting, Copy link,
  Share this job, Post to job boards, Import candidates and the status changes, and the
  first candidate is visible without scrolling at 390×844.
- **A row's own action is a text link**, not a bordered button, on Needs you.
- **Stat tiles are two lines high**: the number beside the chip and label, two across.
- **More pages:** the tab bar stays at four. Reports and Keep in mind are two buttons under the Roles title.
- **Profile header:** short enough that the tabs show on the first screen at 390×844,
  Needs you box included. A 40px avatar beside the name (20px) and rating; `⋯ More` in
  the card's top corner; then one line for role and stage and the contact line. Previous
  and Next are 44px arrows on the breadcrumb line. When the stage was reached is not
  shown (Activity covers it).
- **Needs you on a profile:** one row per item, the chip on the left and its action as
  text on the right. No full-width or stacked buttons.
- **Nothing scrolls sideways to be found.** A module's list of settings wraps onto more
  lines; label and value lists stack.
- Tap targets stay at least 44px.

## Screens (layout rules)

- **Staff layout:** sidebar + top bar on laptop; top bar + bottom tab bar on phone.
  Content max width 1160px, page padding 32px (16px on phone).
- **Page header:** breadcrumbs (13px muted, `ChevronRight` separators) when nested,
  title (`--text-title`) with status chips beside it, one muted line of facts under it,
  actions on the right (primary last). Settings pages: see below.
- **Settings** (`/settings`): every setting the person may open, and nothing they may not,
  grouped People and portal, Hiring, Onboarding, Receipts, Communications. A group heading
  is filled with its module's color, with the module's icon and name. A row is the name, a
  plain line where the name is not enough, the current value ("Not set" in the warning
  color) and a chevron. Two columns on a laptop, one on a phone. "Find a setting" filters
  by name, line and everyday words; Enter opens the only match.
- **A setting's page:** "‹ All settings" first. A module's settings belong to the module
  (its color, its menu, whose last entry is "Hiring settings", "Receipts settings" or
  "Communications settings"), under one title with a short list of the module's settings:
  beside the content on a laptop (900px and wider), wrapped above it on a phone. One page
  per setting, never tabs. Onboarding's two settings are already in its menu, so it gets
  no extra entry.
- **Needs you:** greeting line (600 `--accent-soft-text`: "Good morning, Hannah"),
  title "Needs you", a muted line "9 candidates across 3 roles". Order: an interview
  today as a slim line, stat tiles (a tile at 0 is not shown), one card per role
  (header: title, status chip, active count, "View role" link; rows with avatar, name,
  stage, reason chips and at most one action), onboarding, the week's later interviews,
  then calendar notices as slim rows.
- **Candidate profile** (2026-12-22): breadcrumbs (no trailing arrow) with "n of total"
  and Previous/Next arrows at the right. A header card: avatar 56px, name and rating on
  one line, one muted line of contact facts, actions on the right (Move, Message, Note,
  Schedule, More); the stepper under them says the stage. Each fact shows once above the
  fold. "Note" is the one way to add a note; a note about a rating is a choice in the
  rating dropdown. Under the card the Needs-you band: one slim row per reason (chip,
  what to do, its action). Then the tabs. Overview: resume and notes left, At a glance /
  Writeup / Committee right. **At 1280px and wider** the right column becomes a sticky
  **Properties** panel (added, source, address, votes, steps), with Writeup and
  Committee under it. An empty resume or notes card is one line.
- **Reason chips** (`components/display/reason-chip.tsx`): one colour per reason everywhere. New and
  New reply `info`; No reply and time problems `warning`; Next step waiting, Confirm
  interview time and Onboarding `accent`; Step returned `success`; Not told and message
  problems `danger`.
- **Sidebar** also lists Reports and Keep in mind for people who manage candidates.
- **Roles list:** each open role shows its active candidates by stage in one small
  line ("Applied 5  Interview 3"). The Flags column shows only when a role has a flag.