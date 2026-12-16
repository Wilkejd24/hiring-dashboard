ALTER TABLE "interview" ADD COLUMN "type_name" text;--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD COLUMN "interview_types" jsonb;--> statement-breakpoint
ALTER TABLE "interview" ADD CONSTRAINT "interview_type_name_length" CHECK ("interview"."type_name" is null or char_length("interview"."type_name") between 1 and 60);