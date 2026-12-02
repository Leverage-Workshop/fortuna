CREATE SCHEMA "fortuna_private";
--> statement-breakpoint
CREATE TABLE "fortuna_private"."agent_token_keys" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"key" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_token_keys_singleton" CHECK ("fortuna_private"."agent_token_keys"."id" = 1),
	CONSTRAINT "agent_token_keys_length" CHECK (octet_length("fortuna_private"."agent_token_keys"."key") >= 32)
);
--> statement-breakpoint
ALTER TABLE "fortuna_private"."agent_token_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fortuna_private"."handoff_read_allowlist" (
	"reader_role" "agent_role" NOT NULL,
	"author_role" "agent_role" NOT NULL,
	CONSTRAINT "handoff_read_allowlist_pkey" PRIMARY KEY("reader_role","author_role")
);
--> statement-breakpoint
ALTER TABLE "fortuna_private"."handoff_read_allowlist" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "run_eve_calls" (
	"eve_session_id" text NOT NULL,
	"eve_call_id" text NOT NULL,
	"run_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_eve_calls_pkey" PRIMARY KEY("eve_session_id","eve_call_id")
);
--> statement-breakpoint
ALTER TABLE "run_eve_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "run_eve_calls" ADD CONSTRAINT "run_eve_calls_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "run_eve_calls_run_id_idx" ON "run_eve_calls" USING btree ("run_id");