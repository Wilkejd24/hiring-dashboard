# Story 19.3: Links, resources and news

Look: the same three pictures as story 19.2.

## What

- **Settings, Home page tab** (new permission `portal.manage`, admins only): add, edit, reorder and remove links; write one pinned notice.
- **A link** has a place (big button, Guides and files, Everyday tools), a name, an optional short line, a web address and an icon from a small set. Big buttons sit beside the module tiles.
- **The notice** has a title, an optional line and an optional last day, after which it is gone by itself. One at a time.
- Home shows a section only when it has something in it. Links open in a new tab and say so to screen readers.

## Rules

- `https` addresses only, checked on the server; nothing else can be saved or rendered.
- Everyone signed in sees every link. The Settings tab says so, and says not to put a password in a link or a notice.
- No church web address goes in this public repository: not in code, seed data, tests, screenshots or the PR. Use example.org.
- Changes are recorded like other settings changes.

## Migration 0074, `when` 1800000000000

New tables only. Take part in the system export if other settings do.

## After it is live

HQ sees that the links on the church's staff page and the receipt app are entered, then tells the hiring manager the old page can go.
