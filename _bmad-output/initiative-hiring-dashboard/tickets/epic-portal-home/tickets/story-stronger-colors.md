# Story 19.6: Stronger module colors, Settings at the top, spending on Home

Hiring manager, 2026-12-24: "We will also need to rethink how we use colors. Right now it it too subtle to tell which module you are in." / "I would like for settings in the receipt app on mobile to move to the top not the bottom so it keeps the bottom balnaced." / "would it make sense to display spending on the home page since it is sort of a dahsborard"

Status: approved 2026-12-24 ("Yes, do that"), option A. Drawings in `ux-portal-2026-12/`: `proposed-colors-a.jpg` (not b) and `proposed-home-spending.jpg`. They decide layout and color; names and amounts in them are made up.

## Color
- Laptop: inside a module the whole side menu is filled with the module's color, down to the user menu at its foot. The open page is a white pill with the module's text color. The church mark sits on a white rounded square. "View job listings" stays in Hiring's menu.
- Phone: the top bar is filled, with the module's icon and name. The open entry in the bottom bar has its icon on a filled pill; the bar itself stays white.
- Fills: Hiring `#3F6663`, Receipts `#A65A31`, Communications `#5F483D`, white on them. Onboarding is Wheat `#CCB587` with charcoal `#302F2E` text and icons; its buttons and links on white stay `#80632A`. Add the fill and its text color to the table in `module-colors.ts`.
- Home, the main Settings page and one's own tasks keep the white menu and top bar; their open entry is filled charcoal. Module icons keep their colors there; Home's Onboarding tile is Wheat with a charcoal icon.
- Hover, focus ring, the search field, the user menu and its popup, "Test data only" and any badge must be readable on every fill: 4.5:1 for text, 3:1 for focus and icons, checked by the test that holds the table. Never color alone.
- No flash of another module's color on first load or when moving between modules.

## Settings at the top on phones
- In every module and on Home, Settings leaves the bottom bar and is a gear in the top bar beside the initials, named "Settings", 44px to tap, only for people who have Settings today. It opens `/settings`.
- Bottom bars: Receipts is Home, Receipts, +, Spending, Mileage, with + exactly in the middle. Communications is Home, This week, Calendar, To do, Requests. Hiring is Home, Today, Roles, Search. Onboarding is Home, New hires, Checklists, Good to know for people who can open those, otherwise the outer bar. Outside a module: Home and the modules.
- Someone without some of the Receipts pages still gets + in the middle or, if that is impossible, a bar without a gap.
- Finance leaves the Receipts phone bar: people with finance access get a row at the top of My receipts, "Finance", with how many hand-ins wait, on phones only. The laptop menu keeps Finance.

## Spending on Home
- For anyone who has Receipts: a card "Your spending in December" with this month's total, the year's total, a bar and the top three categories plus "Everything else", in the Spending wheel's colors. The whole card opens Spending for this month, Mine. Amounts come from the same read and rules as the Spending page, so the two always agree; the wheel's treatment of mileage is kept.
- Always the person's own, never everyone's. Nothing spent this month: "Nothing yet this month" with the year's total. Nothing this year: no card.
- It sits beside "Ready to hand in", under "Needs you today" and above Guides, stacked on phones. With nothing to hand in it takes the full width. What was sent back, waits for finance or waits to be paid back stays with the hand-in card as today.
- "Ready to hand in" on Home changes from espresso to the Receipts color with a white button, since espresso now means Communications. The hand-in bar inside Receipts keeps its look.
- Home must not get slower to first paint: the card streams in, with a skeleton of its own height.

## Not in this story
The Settings pages and what is in them (19.7). No migration.
