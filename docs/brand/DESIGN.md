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
- Use Roboto Mono for column headers, badges and numeric metrics, which suits a data
  dashboard.
- Use the serif only for section titles and occasional emphasis, never in tables.
- Chart series order: Terracotta, Seafoam, Espresso, Wheat, Sage, Clay.
