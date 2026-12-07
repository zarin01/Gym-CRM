-- Audit log: every insert, update and delete on a gym table is recorded by a
-- trigger, with the signed-in user from app.user_id. App code can't skip it,
-- and nobody (not even the app role) can rewrite history.

-- Columns whose values never go into the log. Matched by name on every table.
CREATE OR REPLACE FUNCTION app_audit_is_secret(p_column text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT p_column ~ '(token|secret|password)' $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_changes jsonb;
  v_tenant uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;
  v_row := coalesce(v_new, v_old);
  v_tenant := (CASE WHEN TG_TABLE_NAME = 'tenant' THEN v_row->>'id' ELSE v_row->>'tenant_id' END)::uuid;

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(k, CASE WHEN app_audit_is_secret(k) THEN '["[redacted]","[redacted]"]'::jsonb
                                    ELSE jsonb_build_array(v_old->k, v_new->k) END)
      INTO v_changes
      FROM jsonb_object_keys(v_new) k
     WHERE k NOT IN ('created_at', 'updated_at') AND (v_old->k) IS DISTINCT FROM (v_new->k);
    IF v_changes IS NULL THEN RETURN NULL; END IF; -- nothing really changed
  ELSE
    SELECT jsonb_object_agg(k, CASE WHEN app_audit_is_secret(k) THEN '"[redacted]"'::jsonb ELSE v_row->k END)
      INTO v_changes
      FROM jsonb_object_keys(v_row) k
     WHERE k NOT IN ('created_at', 'updated_at');
  END IF;

  INSERT INTO audit_log (tenant_id, actor_user_id, db_role, action, table_name, row_id, changes)
  VALUES (v_tenant, app_user(), session_user, lower(TG_OP), TG_TABLE_NAME, v_row->>'id', v_changes);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- Attach the audit trigger to a table. New gym tables must call this in their
-- migration; packages/db/test/audit.test.ts fails if one is missed.
CREATE OR REPLACE FUNCTION app_audit_attach(p_table regclass) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('DROP TRIGGER IF EXISTS audit ON %s', p_table);
  EXECUTE format('CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON %s
                  FOR EACH ROW EXECUTE FUNCTION app_audit_row()', p_table);
END $$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'audit_log'
       AND (c.relname = 'tenant' OR EXISTS (
            SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped))
  LOOP
    PERFORM app_audit_attach(t::regclass);
  END LOOP;
END $$;
--> statement-breakpoint
-- Append-only: block updates, deletes and truncates for every role.
-- (Retention, if ever needed, is a deliberate migration that drops this trigger.)
CREATE OR REPLACE FUNCTION app_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE = '42501';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION app_audit_immutable();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION app_audit_immutable();
--> statement-breakpoint
-- The app may only read (RLS then limits it to owners and admins of the gym).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON audit_log FROM gymcrm_app;
--> statement-breakpoint
GRANT SELECT ON audit_log TO gymcrm_app;
--> statement-breakpoint
-- App-level events that aren't a row change (an email sent, a list exported).
-- Recorded for the current gym and user; callers can't pick either.
CREATE OR REPLACE FUNCTION app_audit_event(p_action text, p_table text, p_row_id text, p_meta jsonb)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT app_in_tenant() THEN RAISE EXCEPTION 'not_in_gym' USING ERRCODE = '42501'; END IF;
  IF p_action !~ '^[a-z_]+\.[a-z_]+$' THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023'; END IF;
  IF octet_length(coalesce(p_meta::text, '')) > 8192 THEN RAISE EXCEPTION 'meta_too_large' USING ERRCODE = '22023'; END IF;
  INSERT INTO audit_log (tenant_id, actor_user_id, db_role, action, table_name, row_id, changes)
  VALUES (app_tenant(), app_user(), session_user, p_action, p_table, p_row_id, p_meta);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_audit_row(), app_audit_attach(regclass), app_audit_event(text, text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_audit_event(text, text, text, jsonb) TO gymcrm_app;
