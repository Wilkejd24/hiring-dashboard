CREATE TABLE "receipt" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"vendor" text DEFAULT '' NOT NULL,
	"vendor_normalized" text DEFAULT '' NOT NULL,
	"date" date,
	"subtotal_cents" integer,
	"tax_cents" integer,
	"tip_cents" integer,
	"total_cents" integer,
	"currency" text DEFAULT 'USD' NOT NULL,
	"payment_method" text,
	"card_last4" text,
	"purpose" text DEFAULT '' NOT NULL,
	"paid_by" text DEFAULT 'own' NOT NULL,
	"state" text DEFAULT 'to_hand_in' NOT NULL,
	"reading_state" text DEFAULT 'skipped' NOT NULL,
	"confidence" jsonb,
	"flags" jsonb,
	"draft" boolean DEFAULT true NOT NULL,
	"handed_in_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"exported_at" timestamp with time zone,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_id_owner" UNIQUE("id","owner_id"),
	CONSTRAINT "receipt_paid_by_allowed" CHECK ("receipt"."paid_by" in ('own', 'church_card')),
	CONSTRAINT "receipt_state_allowed" CHECK ("receipt"."state" in ('to_hand_in', 'handed_in', 'paid_back', 'done')),
	CONSTRAINT "receipt_state_fits_paid_by" CHECK (("receipt"."state" <> 'paid_back' or "receipt"."paid_by" = 'own') and ("receipt"."state" <> 'done' or "receipt"."paid_by" = 'church_card')),
	CONSTRAINT "receipt_reading_state_allowed" CHECK ("receipt"."reading_state" in ('pending', 'ok', 'failed', 'skipped')),
	CONSTRAINT "receipt_card_last4_shape" CHECK ("receipt"."card_last4" is null or "receipt"."card_last4" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
CREATE TABLE "receipt_account" (
	"id" uuid PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"number" text NOT NULL,
	"name" text NOT NULL,
	"group_name" text,
	"position" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_account_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_account_year_number" UNIQUE("year","number"),
	CONSTRAINT "receipt_account_number_shape" CHECK ("receipt_account"."number" ~ '^[0-9]+([.][0-9]+)?$')
);
--> statement-breakpoint
CREATE TABLE "receipt_account_choice" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"receipt_id" uuid,
	"vendor_normalized" text NOT NULL,
	"suggested_account_id" uuid,
	"chosen_account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_chart_year" (
	"year" integer PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_chart_year_range" CHECK ("receipt_chart_year"."year" between 2000 and 2100)
);
--> statement-breakpoint
CREATE TABLE "receipt_file" (
	"id" uuid PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"kind" text NOT NULL,
	"original_key" text NOT NULL,
	"readable_key" text,
	"thumbnail_key" text,
	"media_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"pages" integer,
	"sha256" text NOT NULL,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_file_original_key_unique" UNIQUE("original_key"),
	CONSTRAINT "receipt_file_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_file_kind_allowed" CHECK ("receipt_file"."kind" in ('image', 'pdf'))
);
--> statement-breakpoint
CREATE TABLE "receipt_hand_in" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"handed_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"finished_by" uuid,
	"finished_at" timestamp with time zone,
	CONSTRAINT "receipt_hand_in_id_owner" UNIQUE("id","owner_id"),
	CONSTRAINT "receipt_hand_in_state_allowed" CHECK ("receipt_hand_in"."state" in ('open', 'finished', 'taken_back')),
	CONSTRAINT "receipt_hand_in_finished_together" CHECK (("receipt_hand_in"."state" = 'finished') = ("receipt_hand_in"."finished_at" is not null) and ("receipt_hand_in"."finished_by" is null or "receipt_hand_in"."finished_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "receipt_hand_in_item" (
	"hand_in_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"receipt_id" uuid,
	"trip_id" uuid,
	"released_at" timestamp with time zone,
	"sent_back_at" timestamp with time zone,
	"sent_back_by" uuid,
	"sent_back_note" text,
	"rate_ten_thousandths" integer,
	"id" uuid PRIMARY KEY NOT NULL,
	CONSTRAINT "receipt_hand_in_item_one_thing" CHECK (num_nonnulls("receipt_hand_in_item"."receipt_id", "receipt_hand_in_item"."trip_id") = 1),
	CONSTRAINT "receipt_hand_in_item_sent_back" CHECK (("receipt_hand_in_item"."sent_back_at" is null) = ("receipt_hand_in_item"."sent_back_by" is null) and ("receipt_hand_in_item"."sent_back_at" is null or "receipt_hand_in_item"."released_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "receipt_line_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"quantity" double precision,
	"amount_cents" integer,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_mileage_rate" (
	"id" uuid PRIMARY KEY NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"rate_ten_thousandths" integer NOT NULL,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_mileage_rate_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_mileage_rate_range" CHECK ("receipt_mileage_rate"."rate_ten_thousandths" > 0 and "receipt_mileage_rate"."rate_ten_thousandths" < 100000),
	CONSTRAINT "receipt_mileage_rate_dates" CHECK ("receipt_mileage_rate"."ends_on" is null or "receipt_mileage_rate"."ends_on" >= "receipt_mileage_rate"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "receipt_person" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"home_label" text,
	"home_lat" double precision,
	"home_lon" double precision,
	"area_label" text,
	"area_lat" double precision,
	"area_lon" double precision,
	"role_title" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_reading" (
	"id" uuid PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"model" text NOT NULL,
	"error_code" text,
	"attempts" integer DEFAULT 1 NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"open_to" text DEFAULT 'nobody' NOT NULL,
	"church_label" text,
	"church_lat" double precision,
	"church_lon" double precision,
	"rate_checked_on" date,
	"rate_check_months" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_settings_single" CHECK ("receipt_settings"."id" = 1),
	CONSTRAINT "receipt_settings_open_to_allowed" CHECK ("receipt_settings"."open_to" in ('nobody', 'admins', 'everyone')),
	CONSTRAINT "receipt_settings_check_months_allowed" CHECK ("receipt_settings"."rate_check_months" in (1, 3, 6))
);
--> statement-breakpoint
CREATE TABLE "receipt_split" (
	"id" uuid PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"account_id" uuid,
	"amount_cents" integer,
	"note" text,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_trip" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"date" date NOT NULL,
	"miles_hundredths" integer NOT NULL,
	"round_trip" boolean DEFAULT false NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"from_label" text,
	"from_lat" double precision,
	"from_lon" double precision,
	"to_label" text,
	"to_lat" double precision,
	"to_lon" double precision,
	"state" text DEFAULT 'to_hand_in' NOT NULL,
	"handed_in_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"exported_at" timestamp with time zone,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_trip_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_trip_id_owner" UNIQUE("id","owner_id"),
	CONSTRAINT "receipt_trip_miles_positive" CHECK ("receipt_trip"."miles_hundredths" > 0),
	CONSTRAINT "receipt_trip_state_allowed" CHECK ("receipt_trip"."state" in ('to_hand_in', 'handed_in', 'paid_back'))
);
--> statement-breakpoint
CREATE TABLE "receipt_usual_trip" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"label" text NOT NULL,
	"miles_hundredths" integer NOT NULL,
	"round_trip" boolean DEFAULT false NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"from_label" text,
	"from_lat" double precision,
	"from_lon" double precision,
	"to_label" text,
	"to_lat" double precision,
	"to_lon" double precision,
	"old_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_usual_trip_old_id_unique" UNIQUE("old_id"),
	CONSTRAINT "receipt_usual_trip_miles_positive" CHECK ("receipt_usual_trip"."miles_hundredths" > 0)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "finance_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_account" ADD CONSTRAINT "receipt_account_year_receipt_chart_year_year_fk" FOREIGN KEY ("year") REFERENCES "public"."receipt_chart_year"("year") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_account_choice" ADD CONSTRAINT "receipt_account_choice_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_account_choice" ADD CONSTRAINT "receipt_account_choice_receipt_id_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipt"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_account_choice" ADD CONSTRAINT "receipt_account_choice_suggested_account_id_receipt_account_id_fk" FOREIGN KEY ("suggested_account_id") REFERENCES "public"."receipt_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_account_choice" ADD CONSTRAINT "receipt_account_choice_chosen_account_id_receipt_account_id_fk" FOREIGN KEY ("chosen_account_id") REFERENCES "public"."receipt_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_file" ADD CONSTRAINT "receipt_file_receipt_id_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in" ADD CONSTRAINT "receipt_hand_in_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in" ADD CONSTRAINT "receipt_hand_in_finished_by_user_id_fk" FOREIGN KEY ("finished_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in_item" ADD CONSTRAINT "receipt_hand_in_item_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in_item" ADD CONSTRAINT "receipt_hand_in_item_sent_back_by_user_id_fk" FOREIGN KEY ("sent_back_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in_item" ADD CONSTRAINT "receipt_hand_in_item_hand_in_fk" FOREIGN KEY ("hand_in_id","owner_id") REFERENCES "public"."receipt_hand_in"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in_item" ADD CONSTRAINT "receipt_hand_in_item_receipt_fk" FOREIGN KEY ("receipt_id","owner_id") REFERENCES "public"."receipt"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_hand_in_item" ADD CONSTRAINT "receipt_hand_in_item_trip_fk" FOREIGN KEY ("trip_id","owner_id") REFERENCES "public"."receipt_trip"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_line_item" ADD CONSTRAINT "receipt_line_item_receipt_id_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_person" ADD CONSTRAINT "receipt_person_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_reading" ADD CONSTRAINT "receipt_reading_receipt_id_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_settings" ADD CONSTRAINT "receipt_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_split" ADD CONSTRAINT "receipt_split_receipt_id_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_split" ADD CONSTRAINT "receipt_split_account_id_receipt_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."receipt_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_trip" ADD CONSTRAINT "receipt_trip_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_usual_trip" ADD CONSTRAINT "receipt_usual_trip_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "receipt_owner_date_idx" ON "receipt" USING btree ("owner_id","date");--> statement-breakpoint
CREATE INDEX "receipt_owner_vendor_idx" ON "receipt" USING btree ("owner_id","vendor_normalized");--> statement-breakpoint
CREATE INDEX "receipt_owner_state_idx" ON "receipt" USING btree ("owner_id","state");--> statement-breakpoint
CREATE INDEX "receipt_account_choice_owner_vendor_idx" ON "receipt_account_choice" USING btree ("owner_id","vendor_normalized");--> statement-breakpoint
CREATE INDEX "receipt_file_receipt_idx" ON "receipt_file" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_file_sha256_idx" ON "receipt_file" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "receipt_hand_in_owner_idx" ON "receipt_hand_in" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "receipt_hand_in_state_idx" ON "receipt_hand_in" USING btree ("state");--> statement-breakpoint
CREATE INDEX "receipt_hand_in_item_hand_in_idx" ON "receipt_hand_in_item" USING btree ("hand_in_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receipt_hand_in_item_receipt_held" ON "receipt_hand_in_item" USING btree ("receipt_id") WHERE "receipt_hand_in_item"."released_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "receipt_hand_in_item_trip_held" ON "receipt_hand_in_item" USING btree ("trip_id") WHERE "receipt_hand_in_item"."released_at" is null;--> statement-breakpoint
CREATE INDEX "receipt_line_item_receipt_idx" ON "receipt_line_item" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_reading_receipt_idx" ON "receipt_reading" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_split_receipt_idx" ON "receipt_split" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "receipt_split_account_idx" ON "receipt_split" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "receipt_trip_owner_date_idx" ON "receipt_trip" USING btree ("owner_id","date");--> statement-breakpoint
CREATE INDEX "receipt_usual_trip_owner_idx" ON "receipt_usual_trip" USING btree ("owner_id");
--> statement-breakpoint
-- Story 21.1: rates never overlap. Added by hand: drizzle cannot declare an exclusion constraint. Both ends count,
-- and no end means no end. Range types index with gist without an extension.
ALTER TABLE "receipt_mileage_rate" ADD CONSTRAINT "receipt_mileage_rate_no_overlap" EXCLUDE USING gist (daterange("starts_on", "ends_on", '[]') WITH &&);
