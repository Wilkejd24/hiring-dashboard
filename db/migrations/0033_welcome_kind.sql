-- Epic 8 story 8.5: the new message kind. Alone in its migration: a new enum value can't be used in the transaction that adds it.
ALTER TYPE "public"."message_kind" ADD VALUE 'welcome';--> statement-breakpoint
