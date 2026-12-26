ALTER TABLE "time_off_settings" DROP CONSTRAINT "time_off_settings_two_people";--> statement-breakpoint
ALTER TABLE "time_off_settings" ALTER COLUMN "backup_id" DROP NOT NULL;