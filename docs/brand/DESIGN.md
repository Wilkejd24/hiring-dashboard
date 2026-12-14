# Christ Community Church: design system

This is the design source of truth for the hiring dashboard. It is taken from the
church's brand guide, [`CCC-Brand-Refresh.pdf`](./CCC-Brand-Refresh.pdf), which has
22 pages. When this file and the PDF disagree, the PDF wins. Update this file to match.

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
  borders and button fills, not small body text. White text on a Terracotta button
  is about 3.8:1, so make button labels bold and at least 14px (WCAG "large text").
  Charcoal on Terracotta is no better, at about 3.5:1.
- Charcoal on Porcelain is about 12:1.
- Seafoam and the light palette colors are for fills and backgrounds, not text.

## Typography

> **Staff app:** the hiring dashboard does not follow this table. See
> [App typography (staff app)](#app-typography-staff-app) below, which overrides it.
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
- **Symbol:** a shield with a cross cut out of it. Keep at least 0.5" (100px) of
  clear space. It may bleed off the outer edges of a page. Use it for the favicon and
  app icon.
- **Inverse:** two-toned (Terracotta symbol, white type) or single-color white, for
  dark surfaces.

## Patterns and textures

- **Primary pattern:** a grid of small "+" crosses, in Terracotta on light or white
  on dark. Use it lightly, for example in empty states or a sidebar background.
- **Secondary pattern:** tiled shield shapes, tone on tone.
- **Texture:** digital noise and scratch overlays on dark photos. Use them for
  marketing, not data views.

## Applying this to the dashboard

- Background Porcelain, cards white or Alabaster, text Charcoal, accent Terracotta.
- Type follows [App typography (staff app)](#app-typography-staff-app): the sans
  only, no serif or Roboto Mono.
- Chart series order: Terracotta, Seafoam, Espresso, Wheat, Sage, Clay.

## App typography (staff app)

Decided by the hiring manager on 2026-12-14 (option A, "sans only", in
`_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/typography-options.html`).
The thin, widely spaced Roboto Mono capitals and the Instrument Serif titles were hard
to read in daily use. **For the staff app this section overrides the Typography table
above.** The church brand itself is unchanged.

### Rules

1. **One typeface.** Everything uses the system sans (`--font-sans`, SF Pro on Apple
   devices). No Instrument Serif and no Roboto Mono anywhere in the app or its emails.
2. **No italic.** Quotes and reasons are upright, set off by a left rule.
3. **Sentence case.** No `text-transform: uppercase` except the page title (h1).
   No letter spacing above `0.01em` except the h1's `-0.01em`.
4. **Minimum sizes.** Nothing under 12px. Labels, table headers and badges 12–13px.
   Body 15–16px.
5. **Minimum weights.** Text under 14px is semibold (600). Nothing below 400.
6. **Numbers** in tables and counts use `font-variant-numeric: tabular-nums`, not mono.
7. **Colour of small text.** Labels in Espresso `#5F483D` or Charcoal. Secondary text
   no lighter than `#6d6a66` on white.

### Roles

| Role | Style |
|---|---|
| Page title (h1) | Sans, Black (900), uppercase, `-0.01em`, 30px. Unchanged: the brand anchor. |
| Dialog, empty-state and form titles (h2) | Sans, Bold (700), 20–22px, sentence case. |
| Sub-heading (h3) | Sans, Semibold (600), 18px. |
| Card and section titles (h4) | Sans, Bold (700), 16px, Charcoal, sentence case. |
| Eyebrow, form label, `dt` (`.eyebrow`) | Sans, Semibold (600), 13px, Espresso, sentence case. |
| Table column header | Sans, Semibold (600), 13px, Espresso, sentence case. |
| Badge | Sans, Semibold (600), 12px, sentence case. |
| Timestamps, IDs, counts | Sans, Regular, 12–14px, `tabular-nums`. |
| Body | Sans, Regular, 15–16px. |

### CSS

```css
h1 { font-family: var(--font-sans); font-weight: 900; text-transform: uppercase; letter-spacing: -0.01em; }
h2 { font-family: var(--font-sans); font-weight: 700; letter-spacing: -0.005em; }
h3 { font-family: var(--font-sans); font-weight: 600; }
h4 { font-family: var(--font-sans); font-weight: 700; font-size: 1rem; line-height: 1.35; }
.eyebrow { font-family: var(--font-sans); font-weight: 600; font-size: 0.8125rem; line-height: 1.35; color: var(--ccc-espresso); }
```

### Interactive states

Decided 2026-12-14 (story "Staff app usability pass"). Every clickable thing looks
clickable. Colours come from the tokens above plus one hover shade,
`--ccc-terracotta-hover: #A5643E` (Terracotta 82% + Charcoal 18%).

| Control | Rest | Hover | Disabled |
|---|---|---|---|
| Primary (Terracotta fill) | `#BF6F42` | fill and border `#A5643E` (Terracotta 82% + Charcoal 18%) | 50% opacity, `not-allowed`, no hover |
| Large primary (sign-in, add user, edit user: Terracotta fill, no border) | `#BF6F42` | fill `#A5643E` | 70% opacity, `not-allowed`, no hover |
| Secondary / outlined (white) | white | background Alabaster `#EBE0C9` | same |
| Icon button (stage ↑ ↓ ✕) | white, Alabaster border | background Alabaster, Charcoal border | 40% opacity |
| Text button and link | underline 1px, or none | underline 2px (appears on links without one); colour unchanged | — |
| Menu item | white | Porcelain (unchanged) | default cursor |
| Drag handle | `⠿`, `cursor: grab` | — | while dragging `grabbing` |

All enabled buttons, links, summaries and menu items: `cursor: pointer`. Focus: unchanged
3px Espresso outline, 2px offset, on `:focus-visible`. No control sets `outline: none`.
Box-styled links (a link that looks like a button or chip) carry no underline and use
the button's hover. The rules live once in `app/globals.css` (`@layer base`) and in the
shared button styles in `app/(staff)/roles/ui.tsx`.
