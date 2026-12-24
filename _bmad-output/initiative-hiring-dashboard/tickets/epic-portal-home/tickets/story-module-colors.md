# Story 19.5: A color for each module

Hiring manager, 2026-12-24: "I'd liek for each module to have a different primary color form our pallette. That will be the main color used for things liek buttons, etc. It also helps you remember what module you're in"

Status: approved 2026-12-24 ("Build these colors"), as drawn in `ux-portal-2026-12/module-colors.jpg`. In progress on `claude/module-colors`.

| Module | Palette color | accent | hover | soft | soft text |
|---|---|---|---|---|---|
| Receipts and mileage | Terracotta | `#A65A31` | `#8F4D2A` | `#FBEEE5` | `#8F4D2A` |
| Hiring | Seafoam, deepened | `#3F6663` | `#34544F` | `#E4ECEB` | `#34544F` |
| Onboarding | Wheat, deepened | `#80632A` | `#6B5222` | `#F6EFDD` | `#6B5222` |
| Communications | Espresso | `#5F483D` | `#4B3830` | `#EFE7E2` | `#5F483D` |
| Home, Settings, account | Charcoal | `#302F2E` | `#454443` | `#EFEDEA` | `#302F2E` |

White on each accent is at least 5:1. Sage and Clay stay free: they already mean done and refused; status chips keep their colors in every module.

- One place holds the table; the module's section (`sectionOf`) sets the portal's own variables (`--accent`, `--accent-hover`, `--accent-soft`, `--accent-soft-text`, `--brand` for the focus ring and active underline). Components keep using those variables; hard-coded terracotta in staff pages is replaced by them.
- Shows in: primary buttons, links, the chosen tab, the active menu entry, the module's icon in the menu and its tile on Home, the module's name with its icon in the phone's top bar. Dialogs and menus opened in a module have its color too, and moving between modules changes it at once.
- The church mark stays terracotta. Public pages (jobs, apply, sign-in, welcome) and emails do not change.
- Never color alone: the module's name and icon are always there.
- A new module must name its color; a test fails without one, checks 4.5:1 contrast for each pair, and that no two modules share one.
