ALTER TABLE "message" ADD COLUMN "delivery" text;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "delivery_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "message_provider_id_idx" ON "message" USING btree ("provider_id") WHERE "message"."provider_id" is not null;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_delivery_allowed" CHECK ("message"."delivery" is null or "message"."delivery" in ('delivered', 'bounced', 'complained'));--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_delivery_with_time" CHECK (("message"."delivery" is null) = ("message"."delivery_at" is null));