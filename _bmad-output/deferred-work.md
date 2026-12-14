- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/tickets/story-readable-type-in-the-staff-app-plan.md`
  summary: The role setup page's stage numbers (`stage-editor.tsx`, `text-[#8b8885]`) are lighter than DESIGN.md App typography rule 7 allows (no lighter than `#6d6a66` on white; about 3.5:1 at 12px).
  evidence: Found in story 2.6 review; story 2.6's invariant forbade colour changes, so Sally (UX) should decide the new colour.
- source_plan: `_bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/tickets/story-import-and-text-search-hardening-plan.md`
  summary: `importResult` in src/access/import.ts logs a failed import transaction's `error.message`, which for a Drizzle query error includes the query params (CSV names and emails); log the error's name only.
  evidence: drizzle-orm `DrizzleQueryError` builds its message as "Failed query: …\nparams: …" (node_modules/drizzle-orm/errors.js); found in story 6.4 review, pre-existing and outside that diff.
