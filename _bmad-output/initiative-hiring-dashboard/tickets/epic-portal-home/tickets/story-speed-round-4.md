# Story 19.12: Speed round 4

Hiring manager, 2026-12-24: "begin another round of speed and efficiency improvements after this. THe website is lowing down wiht all the additions".

## What real use shows (2026-12-24, about 20 hours, `hq/tools/pt.py`; median/slowest tenth, ms; few visits, so a guide only)
| What | Now | Note |
|---|---|---|
| Home, opened fresh | 1345/3878 (15) | 603/1163 of it computing; 48 to 106 database statements on 10 connections |
| Home, clicked to | 442/662 (14) | page work 168/297, so more than half is outside the page's own work |
| Receipts, clicked to | 312/738 (19) | page work 108/186 |
| Spending, clicked to | 417/778 (18) | page work 113/199 |
| Communications, clicked to (3 h) | 468/685 (9) | 343/567 computing |
| Message templates, clicked to | 415/761 (11) | page work 56/219 |
| Session check (`/api/auth/get-session`) | 279/414 (32) | 222/364 computing |
| 22 December, for comparison | candidate 547/1062, role 529/1101, Today 563/984 | not the same pages |

Leads, to be proven before anything is built on them:
1. **Home does the most work of any page**, and every person starts there. It grew with each module's card.
2. **Computing outside the page's own work**: the slowest tenth of nearly every request, prefetches included, costs 250 to 400 ms of computing. That looks like a cold start: the server code has grown. Compare the server bundle's size and start time now with 22 December.
3. **Prefetching**: about 500 of the logged requests were prefetches, more than real clicks. Menu rows, Home cards and Settings rows prefetch on hover or touch. Each costs computing and may start another cold copy.
4. **The first visit after a quiet spell** waits 1.5 to 3.5 seconds on the database, which sleeps by choice. No keep-warm pings. What can be shown before the database answers?
5. What the browser downloads: script and style per page, compared with 22 December.

## Requirements
1. **Measure first**, against made-up data in the size of real use, with a repeatable script. Record before and after for: Home, Receipts, Spending, Communications, Settings, Today, a candidate; fresh and clicked; server bundle and cold start; script sent to the browser.
2. Fix what the numbers show, biggest first. Several small PRs, each with its own before and after. A change that doesn't measurably help is dropped.
3. **Nothing changes in what people see or may do.** Same screens, words, permissions and access log. Show the page at once and fill in the slow parts where that is honest.
4. Home stays correct for each person; nothing personal is stored where another person could get it.
5. A guard so it doesn't creep back: a test that fails when Home's database statements or a page's script size grow past a set limit.
6. Last: remove the temporary `page_timing` log, only when HQ says so.

## Limits
No paid service. No keep-warm pings. No migration without asking HQ for a number (indexes included). Builders don't touch Cloudflare or Neon settings; HQ reads live numbers and passes them on. The walkthrough (19.10), menu numbers (19.8), leaving step (19.9), Communications 22.7 and Here (21.9) are about to merge: measure now, but build on main after 19.8 and 19.10 are in, since both change Home and the menu.
