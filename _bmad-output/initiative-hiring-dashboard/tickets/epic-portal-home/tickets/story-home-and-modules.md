# Story 19.2: Home and modules

Look: `ux-portal-2026-12/home-hiring.jpg`, `home-staff.jpg`, `home-staff-phone.jpg`, approved by the hiring manager on 2026-12-23 ("Build it like this"). They replace `home.jpg`. Use the app's own components and tokens; `mockup-home-v2.py` only shows spacing and wording.

## What

- **`/` is the portal home** for everyone: greeting, date, tiles, "Needs you today". Links and news come in story 19.3; leave no empty section or placeholder for them.
- **Today moves to `/today`**, unchanged. Everything that means Today goes there: menu, links, `redirect`, `revalidatePath`, and links in new emails. A change made from either page refreshes both. An old link to `/` still lands somewhere useful, because Home shows what needs the person.
- **Tiles** come from one list of modules, each with the permission it needs. Hiring is the only one now: open roles and new applicants for those who manage hiring, a plain line for interviewers. Counts follow the same limits as Today.
- **Needs you today** shows today's interviews, then what is waiting on the person, then new applicants per role: five rows at most, same buttons and dialogs as Today, then "See all in Hiring". Nothing waiting: the section is not shown. Reuse the Today read; do not write a second one.
- **Menu.** Brand reads "Christ Community" and "Staff portal". Home, Hiring, Settings. Inside Hiring its pages (Today, Roles, Reports, Keep in mind) show under it. Staff see Home only.
- **Phone.** Tab bar on Home: Home, Hiring, Settings. In Hiring: Home, Today, Roles, Search, Settings. Staff have no tab bar.

## Rules

- Tiles and menu are chosen from permissions, never from role names.
- Greeting and tiles show at once; the list streams in. Home must not be slower than Today is now.
- Staff cause no hiring read at all.

## Tests

Home for admin, interviewer with and without something waiting, and Staff; Today at `/today`; the row limit; a limited role never counted for someone outside it.
