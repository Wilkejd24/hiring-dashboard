# Story 21.8: One Mine and Everyone switch for Spending

Hiring manager, 2026-12-24: "right now the spending toggle for mine/everyone is in each line item. I'd rather it be on the page so it affects everything at once rahter than individually going in and turnign it on."

- One switch, Mine or Everyone, at the top of Spending beside the period. It changes everything on the page at once: the total, the wheel, every line's amount and the open line's detail. The switch inside a line goes away.
- It opens on Mine. The choice is in the address, and stays when the period changes or a line is opened or closed. Links that used the old per-line view still open that line with the switch set the same way.
- **Who sees what does not change.** This is the rule from before ("total spending which tally's up all staff spending in that category", for a category the person has spent in):
  - Someone without finance access sees, under Everyone, only the categories they have spent in themselves in that period, each with all staff's total. The total and the wheel are the sum of those, and one plain line says so: "All staff, in the categories you've spent in." No names, no other people's receipts, no categories they have not used, no one else's mileage. Lines that stay their own only (their mileage, "No account yet") are left out of Everyone's total, and the page does not show them there.
  - With finance access, Everyone is all categories, mileage included, with the totals per person in an open line, as now. The separate list of categories only others have spent in folds into this one list.
- Under Everyone each line shows all staff's amount, with "yours" beneath it in small text. An open line under Everyone shows what it shows today for Everyone; under Mine, one's own receipts.
- Lines sort by the amounts shown. The wheel's colors follow the lines shown.
- The numbers come from the one calculation in `src/access/receipts-spending.ts`; what the switch may return is decided there, never on the page. Home's card stays one's own and opens Mine.
