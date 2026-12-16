# Capture tools (made-up data only)

Used for the 2026-12-16 visual redesign review. They are not part of the app or its tests.

1. Local Postgres with a migrated `hiring_dashboard_dev` database (README "Local development").
2. Copy these files to `.data/seed/` (git-ignored) and run
   `npx vitest run --config .data/seed/vitest.seed.config.ts` to seed made-up roles and candidates.
3. `npm run build && npm run start -- -p 3000` with a `.env.local` that uses `EMAIL_TRANSPORT=capture`.
4. `OUT=<folder> node .data/seed/shots.cjs` (current screens), `welcome.cjs` (welcome page),
   `node .data/seed/mock.cjs` (direction mockups). The role and application ids in `shots.cjs`
   are from one seed run; update them from the database after re-seeding.

Chromium: the scripts launch `/opt/pw-browsers/chromium` (Claude cloud sessions); change the path elsewhere.
