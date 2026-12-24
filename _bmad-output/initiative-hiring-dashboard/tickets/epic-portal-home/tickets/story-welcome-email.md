# Story 19.24: A welcome email for a new person

Hiring manager, 2026-12-24: "i added a new staff member as a user and it did not email them any information on how toaccess the portal or waht it was or anything"

## Requirements
1. **Add a person** (Settings, People) has a tick box, ticked at the start: "Email them how to sign in". The button says "Add and email" when ticked, "Add person" when not. Pressing it is the Send: nothing goes out without it.
2. After adding: "Added Sam. The welcome email is on its way." If the email could not be sent, the person is still added, and the page says so and how to try again.
3. **A person's page** has a "Welcome email" row for anyone active: when it was last sent (or "Not sent yet") and a button, "Send it" or "Send again". This is how someone added before today gets theirs.
4. Only people who may manage users can send it. Someone whose access is off cannot be sent one. Sending is logged as `user.welcome_sent` with who sent it and to whom; the "last sent" date is read from there. No migration.
5. Pressing twice sends one email. Sending again is held for a minute, and says so.

## The email
Short, plain, in the portal's own email look, from the portal's usual sender; replies follow what `src/platform/email.ts` does today.
- Subject: "Welcome to the Christ Community Church staff portal"
- "Hi Sam," then: "[Name of who added you] added you to our staff portal. It's one place for the things we use at work." Then only what this person can open today, in a few words each, taken from the same rules as the menu (for example Receipts: hand in receipts and mileage). Never name something they can't open.
- **How to sign in**, three short steps: open the staff address; type this email address (show it); open the email the portal sends and sign in. No password to remember. The words must stay true when signing in by code (19.21) arrives: say "the portal emails you a way to sign in".
- One button: "Open the staff portal", to the sign-in page at the staff address (`staffUrl()`), **not** a sign-in link: this email never signs anyone in and holds no secret.
- One line: after signing in, "Getting started" on Home shows them around, and how to put the portal on their phone.
- "If you weren't expecting this, you can ignore it."
- Names are escaped in the HTML; there is a plain text version.

## Limits
Small and separate: 19.22 is changing the same People pages, so put the sending in its own file and touch the form and the person's page as little as possible. Sign-in itself does not change. No email is ever really sent in tests.

## Tests
Added with the box ticked: one email, right address, right words. Unticked: none. No permission, or access off: refused and logged. Twice in a row: one. A failed send leaves the person added. The email names only modules they can open, and has no sign-in token. A name with `<` in it is shown as text.
