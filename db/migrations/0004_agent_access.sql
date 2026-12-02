-- Database-side isolation of handoff documents (PRD "How eve enforces this"). Agent tools never
-- read handoff_documents as the table owner: they switch to the `fortuna_agent` role inside a
-- transaction and set `fortuna.agent_token`, a short-lived token naming the run and the caller's
-- agent role, signed with the key in fortuna_private.agent_token_keys. These policies then return
-- only that run's documents whose author role is on the caller's allowlist, and accept only
-- documents authored as the caller. A missing, forged or expired token sees nothing.
--
-- Token format: hex(payload JSON) "." hex(HMAC-SHA256(key, hex payload)), payload
-- {"run_id", "agent_role", "exp"} with exp in Unix seconds (src/lib/tools/agent-token.ts).

-- pgcrypto for HMAC and key generation. Supabase already has it in `extensions`; local Docker
-- Postgres gets it there too, so the functions below can name it the same way.
CREATE SCHEMA IF NOT EXISTS extensions;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
--> statement-breakpoint

-- The role agent tools run as. NOLOGIN and no BYPASSRLS, so the policies apply to it. Roles are
-- cluster-wide, so it may already exist (another database on the same local server).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'fortuna_agent') THEN
    CREATE ROLE fortuna_agent NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
-- The app's own login role must be able to SET ROLE to it. On Supabase that is `postgres`, which
-- holds ADMIN on roles it creates but, with createrole_self_grant empty, not SET.
GRANT fortuna_agent TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint

INSERT INTO fortuna_private.agent_token_keys (id, key) VALUES (1, extensions.gen_random_bytes(32));
--> statement-breakpoint

-- Mirrors HANDOFF_READ_ALLOWLIST in src/lib/tools/allowlist.ts.
INSERT INTO fortuna_private.handoff_read_allowlist (reader_role, author_role) VALUES
  ('scenario_parser', 'scenario_parser'),
  ('actor', 'scenario_parser'),
  ('actor', 'actor'),
  ('political_constraint', 'political_constraint'),
  ('economic_constraint', 'economic_constraint'),
  ('geopolitical_constraint', 'geopolitical_constraint'),
  ('legal_constraint', 'legal_constraint'),
  ('consensus', 'consensus'),
  ('judge', 'scenario_parser'),
  ('judge', 'actor'),
  ('judge', 'political_constraint'),
  ('judge', 'economic_constraint'),
  ('judge', 'geopolitical_constraint'),
  ('judge', 'legal_constraint'),
  ('judge', 'consensus'),
  ('judge', 'judge'),
  ('market_mapper', 'scenario_parser'),
  ('market_mapper', 'judge'),
  ('market_mapper', 'market_mapper');
--> statement-breakpoint

-- The verified token payload, or NULL when the token is missing, malformed, forged or expired.
-- SECURITY DEFINER so it can read the key, which fortuna_agent can't.
CREATE FUNCTION fortuna_private.agent_claims() RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  token text := pg_catalog.current_setting('fortuna.agent_token', true);
  payload_hex text;
  signing_key bytea;
  claims jsonb;
BEGIN
  IF token IS NULL OR token !~ '^([0-9a-f]{2})+\.[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  payload_hex := pg_catalog.split_part(token, '.', 1);
  SELECT k.key INTO signing_key FROM fortuna_private.agent_token_keys AS k WHERE k.id = 1;
  IF signing_key IS NULL
     OR pg_catalog.encode(extensions.hmac(pg_catalog.convert_to(payload_hex, 'UTF8'), signing_key, 'sha256'), 'hex')
        <> pg_catalog.split_part(token, '.', 2) THEN
    RETURN NULL;
  END IF;
  claims := pg_catalog.convert_from(pg_catalog.decode(payload_hex, 'hex'), 'UTF8')::jsonb;
  IF (claims ->> 'exp')::double precision <= extract(epoch FROM pg_catalog.now()) THEN
    RETURN NULL;
  END IF;
  RETURN claims;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION fortuna_private.agent_run_id() RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT (fortuna_private.agent_claims() ->> 'run_id')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION fortuna_private.agent_role() RETURNS public.agent_role
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT (fortuna_private.agent_claims() ->> 'agent_role')::public.agent_role $$;
--> statement-breakpoint
-- The author roles the caller may read; empty without a valid token. SECURITY DEFINER so it can
-- read the allowlist table.
CREATE FUNCTION fortuna_private.agent_readable_authors() RETURNS public.agent_role[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(a.author_role), '{}')
  FROM fortuna_private.handoff_read_allowlist AS a
  WHERE a.reader_role = fortuna_private.agent_role()
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION fortuna_private.agent_claims(), fortuna_private.agent_run_id(),
  fortuna_private.agent_role(), fortuna_private.agent_readable_authors() FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA fortuna_private TO fortuna_agent;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION fortuna_private.agent_claims(), fortuna_private.agent_run_id(),
  fortuna_private.agent_role(), fortuna_private.agent_readable_authors() TO fortuna_agent;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO fortuna_agent;
--> statement-breakpoint
-- No UPDATE or DELETE: a dossier, once handed off, stays as written.
GRANT SELECT, INSERT ON public.handoff_documents TO fortuna_agent;
--> statement-breakpoint

-- The uncorrelated subqueries make Postgres evaluate each function once per statement, not per row.
CREATE POLICY handoff_documents_agent_select ON public.handoff_documents
  FOR SELECT TO fortuna_agent
  USING (
    run_id = (SELECT fortuna_private.agent_run_id())
    AND author_role IN (SELECT unnest(fortuna_private.agent_readable_authors()))
  );
--> statement-breakpoint
CREATE POLICY handoff_documents_agent_insert ON public.handoff_documents
  FOR INSERT TO fortuna_agent
  WITH CHECK (
    run_id = (SELECT fortuna_private.agent_run_id())
    AND author_role = (SELECT fortuna_private.agent_role())
  );
