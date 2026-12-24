# Story 21.7: Review receipts without leaving Finance

Hiring manager, 2026-12-24: "in the finance tab, you should be able to review receipts and when you click one it opens on the screen rather than in a new tab, that way you are kept on the page."

Today a receipt's picture on a hand-in's page (`app/(staff)/receipts/finance/[id]/page.tsx`) opens in a new tab, and so does "Open PDF".

- Pressing a receipt (its picture, or its row) opens it over the page. Closing it (Close, Escape, or the phone's back gesture) leaves the page where it was, same scroll, focus back on what was pressed.
- The viewer shows the picture large beside what was entered: vendor, date, amount, account or split, own money or church card, purpose. On a phone the picture comes first and the details sit under it. Pictures can be zoomed. A receipt with several files shows them all, in order. A PDF is drawn on the page with the PDF reader the portal already uses; a file that can't be shown offers a download.
- Previous and Next go through the hand-in's receipts, with "2 of 9", by button and arrow keys. The end does not wrap round.
- "Send back" works from the viewer for whoever may do it now, with the same note and rules, and goes on to the next receipt after. Marking the hand-in paid back stays on the page, not in the viewer.
- From the Finance list, one more press reaches the receipts, as now: the row opens the hand-in. "Open PDF" (list and hand-in) opens the PDF in the same viewer, with Download beside it.
- No new tab anywhere in Finance. Spreadsheet and CSV stay downloads.
- Access does not change: the same reads and the same file route with the same checks and log. Files load when shown, with only the next one fetched ahead.
- Keyboard and screen reader: a real dialog, focus kept inside, the title names the receipt and its place.
