# Story 26.7: Join the leaving step

Drawings: `5-turning-off-access.jpg`, middle and right; the last rows of `1-the-page.jpg` and `4-today-not-planned.jpg`. **Migration: no.** Risk: high (other people's receipts).

Story 19.9's "Before you're done" stays for access turned off without an offboarding. It is never shown in two places.

- **No offboarding:** "Before you're done" as today, and under it "Keys, email and the rest", with "Start offboarding".
- **With one:** the person's page shows one line, "Offboarding, 7 of 22 done", with "Open". What was in "Before you're done" is in two of the offboarding's steps:
  - **Last receipts and mileage:** how many are not handed in. While they can still sign in, only counts, and they hand them in themselves. Once access is off: the total, "Hand in for them", and Finance's filling in, as in 19.9.
  - **Finish what the portal still lists for them:** interviews, committee links and the hiring calendar, each with what 19.9 offers. Turning a link off still asks first.
- Both tick themselves when nothing is left, and open again if something comes back, such as a receipt sent back.
- Reads and permissions are those of `data/access/leaving`: an active person's receipts are never opened, and roles the reader can't see are only counted. Whoever runs it without `user.manage` sees that something is left, and "Ask a Portal admin".
- Finance's own list of people who left something stays.

**Tests.** 19.9's tests still pass unchanged. Nothing is listed twice. A receipt sent back after the step was done. Whoever runs it, without `user.manage` and without finance access.
