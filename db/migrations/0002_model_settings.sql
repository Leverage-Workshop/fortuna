CREATE TABLE "model_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"models" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_presets_user_name_unique" UNIQUE("user_id","name"),
	CONSTRAINT "model_presets_name_length" CHECK (char_length(btrim("model_presets"."name")) BETWEEN 1 AND 60),
	CONSTRAINT "model_presets_models_object" CHECK (jsonb_typeof("model_presets"."models") = 'object')
);
--> statement-breakpoint
ALTER TABLE "model_presets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"models" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "model_settings_singleton" CHECK ("model_settings"."id" = 1),
	CONSTRAINT "model_settings_models_object" CHECK (jsonb_typeof("model_settings"."models") = 'object')
);
--> statement-breakpoint
ALTER TABLE "model_settings" ENABLE ROW LEVEL SECURITY;