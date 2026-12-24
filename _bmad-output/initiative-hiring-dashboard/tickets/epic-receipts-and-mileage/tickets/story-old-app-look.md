# Blend the old app into the portal (adds to 21.2 and 21.3, and holds for 21.4)

Hiring manager, 2026-12-24: "Also i don't like the milelage and receips design. I liek the old app better." And right after: "or try to blend them better". **The old app decides how it works; the portal decides how it feels.** This replaces `ux-receipts-2026-12/` wherever they differ. Spending is built this way and **approved as the reference** (2026-12-24, "Yes, match this"): `ux-receipts-2026-12/built-spending-*.jpg`.

- First run the old app from a copy, with made-up data, no real keys, and look at every receipts and mileage screen on a phone and a desktop. Save pictures as `ux-receipts-2026-12/old-app-*.jpg`. Never edit or push to the old repository.
- From the old app: My receipts, adding, checking, Mileage, the trip sheet, usual trips and my places keep its order of things, layout, controls and sheets, where the buttons sit, lists and swipe actions, words, and empty and waiting states. A person who used it yesterday finds everything without looking.
- From the portal: the frame (sidebar, top bar, phone tabs), colors, type, buttons, fields, cards and icons, from the components it already has, and the accessibility checks. No second set of styles.
- **Closer still**, after seeing the first pictures, 2026-12-24: "How do you hand stuff in, the old app amde this easier. I like the old design so much better." So inside this module the old app's warm look comes along too: its ground, cards, chips, list and shadow colors, and its dark bar and card. Done once, by setting the portal's own color variables for the module's pages (Spending included), not by a second set of components. The frame around it (sidebar, top bar) stays the portal's. Contrast checks still pass.
- Where the two pull apart, keep the old app's layout and draw it with the portal's parts.
- What does not change: access, saving, reading, queueing, limits, amounts and tests of them. If the blend would weaken one of these, keep the rule and tell HQ.
- Leave out what later stories bring (hand in, Finance) without leaving a gap or a dead button.
- Something in the old app that no longer makes sense inside the portal: keep it out and list it for HQ.
- Done: a picture pair, old and new, for every screen, phone first.
