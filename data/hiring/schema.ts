// The Hiring module's tables (arch-epic, story 2.1), gathered from the files in `schema/`. IDs are UUID v7 generated
// in the app; times are stored in UTC. Everything here except `role` and
// `role_setup_version` is applicant data that E06 purges.

export * from "./schema/roles";
export * from "./schema/applications";
export * from "./schema/activity";
export * from "./schema/steps";
export * from "./schema/share-links";
export * from "./schema/committee";
export * from "./schema/records";
export * from "./schema/onboarding";
export * from "./schema/onboarding-given";
export * from "./schema/calendar";
export * from "./schema/interviews";
