ALTER TABLE "role" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "employment_type" text;--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_employment_type_known" CHECK ("role"."employment_type" is null or "role"."employment_type" in ('full_time','part_time','contract','temporary','internship'));