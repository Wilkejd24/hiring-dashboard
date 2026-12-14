CREATE TABLE "document_text" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"method" text,
	"body" text,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', coalesce("body", ''))) STORED,
	"attempts" integer DEFAULT 0 NOT NULL,
	"ocr_pages" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_text_status_allowed" CHECK ("document_text"."status" in ('pending', 'searchable', 'not_searchable')),
	CONSTRAINT "document_text_method_allowed" CHECK ("document_text"."method" is null or "document_text"."method" in ('text', 'ocr', 'mixed')),
	CONSTRAINT "document_text_attempts_not_negative" CHECK ("document_text"."attempts" >= 0),
	CONSTRAINT "document_text_ocr_pages_not_negative" CHECK ("document_text"."ocr_pages" >= 0)
);
--> statement-breakpoint
ALTER TABLE "document_text" ADD CONSTRAINT "document_text_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_text_search_idx" ON "document_text" USING gin ("search");--> statement-breakpoint
CREATE INDEX "document_text_status_updated_idx" ON "document_text" USING btree ("status","updated_at");--> statement-breakpoint
-- Backfill (story 2.5): every document saved before this migration waits for the text sweep.
INSERT INTO "document_text" ("document_id", "status") SELECT "id", 'pending' FROM "document" ON CONFLICT DO NOTHING;
