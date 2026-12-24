# Story 19.21: Sign in with a short code, and open full screen on phones

The hiring manager, 2026-12-24: "but if it's not. webapp doesn't it keep the browser at the bottom?" and "I'd prefer the short code sign in so the app looks better on a phone."

On an iPhone, an icon that opens as its own app has its own cookies. The emailed link opens in Safari, so it signs Safari in and not the app. A code typed into the app fixes that, and the portal can then open without the browser's bar.

## What people see

- The sign-in email has a **6-digit code and the link**. The code comes first and is easy to read and copy. The subject has the code too, so it shows in the phone's notification. It says: works once, lasts 15 minutes, nobody from the church will ever ask for it.
- After "Email me a sign-in link", the same page shows "We emailed you a code" with one field. The phone offers the number keys, and paste works, spaces included. The last digit signs in by itself. "Send a new one" is there, and "Use a different email".
- Coming back to the page after reading the email (the app may have been reloaded meanwhile) still shows the code field.
- The link still works as it does now, on any device.
- A wrong code: "That code isn't right. Check the newest email." Used up or too old: "That code has stopped working. Send a new one."
- An address nobody has gets the same page and the same words at every step, as today.

## Full screen

- The manifest says `standalone`, and iPhones get the matching setting. The walkthrough's phone step and the Getting started page drop "Turn off Open as Web App" and say to leave it on.
- **Without the browser's bar there is no Back button and no address.** Go through every staff page on a phone size in that mode: each needs its own way back. Links to other sites, files, PDFs and spreadsheets need care: a PDF opened in the app's own window with no way out is a trap. Check Hand in's PDF, a candidate's résumé, receipt pictures, onboarding documents and calendar links.
- Space for the phone's status bar at the top and the home line at the bottom, in light, dark and every module's color. The colors behind them follow the page.
- An icon added earlier keeps working as it did.

## Rules

- The code and the link belong to one request. **Using either ends both.** A new request ends the same browser's earlier one for that address. Signing in, or being turned off, ends all of a person's requests.
- The code is random from a safe source, stored only as a keyed hash, compared safely, and never logged, not even when refused.
- It works only in the browser that asked for it. The link has no such limit, as now.
- A small number of wrong tries ends the code, counted in the database so that several at once can't slip past. Wrong tries are also limited per person and per network address, like the other limits.
- Everything the link checks holds for the code: active people only, the same limits on sending, the same session, the same log entries, with the way they signed in. Refused codes are logged by reason.
- No new accounts, no passwords, no change to how long a session lasts.
- The sign-in page's address, the staff address rules and the new-hire and committee links stay as they are.

## Tests

- Right, wrong, expired, reused, replaced and someone else's code; link after code and code after link; two tries at once; too many tries; another browser; a person turned off between asking and typing.
- An unknown address can't be told from a known one, by words, status or anything set in the browser.
- The email in text and HTML. The page with a keyboard and a screen reader, at 390 pixels and on a laptop.

HQ does a separate security read before this goes live.
