-- Privacy: encrypted columns stay out of the audit log, and a sanctioned
-- "erase this person" path that also scrubs their personal data from history.

-- Encrypted columns (*_enc) are ciphertext already, but there's no reason to
-- copy them into the log either.
CREATE OR REPLACE FUNCTION app_audit_is_secret(p_column text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT p_column ~ '(token|secret|password)' OR p_column ~ '_enc$' $$;
--> statement-breakpoint
SELECT app_audit_attach('person_sensitive');
--> statement-breakpoint
-- Still append-only, with one exception: app_erase_person() (below) may
-- rewrite the `changes` of existing rows, and nothing else, to scrub erased
-- personal data. The app role has no UPDATE grant and can't reach this path
-- except through that function.
CREATE OR REPLACE FUNCTION app_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND current_setting('app.audit_erasing', true) = 'on'
     AND current_user <> 'gymcrm_app'
     AND NEW.id = OLD.id AND NEW.tenant_id = OLD.tenant_id AND NEW.action = OLD.action
     AND NEW.actor_user_id IS NOT DISTINCT FROM OLD.actor_user_id AND NEW.db_role = OLD.db_role
     AND NEW.table_name IS NOT DISTINCT FROM OLD.table_name AND NEW.row_id IS NOT DISTINCT FROM OLD.row_id
     AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE = '42501';
END $$;
--> statement-breakpoint
-- Replace the values of the named keys with "[erased]" (insert rows hold values,
-- update rows hold [old, new] pairs; both become "[erased]").
CREATE OR REPLACE FUNCTION app_audit_erase_keys(p_changes jsonb, p_keys text[]) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(
    (SELECT jsonb_object_agg(k, CASE WHEN k = ANY (p_keys) THEN '"[erased]"'::jsonb ELSE v END) FROM jsonb_each(p_changes) AS e(k, v)),
    p_changes)
$$;
--> statement-breakpoint
-- Right to erasure, for owners and admins of the person's gym. The person row
-- stays (payments and attendance keep pointing at it, as tax records need),
-- but everything that identifies them is removed: name, contact details,
-- date of birth, custom fields, encrypted medical/emergency data, the link to
-- their login, pending invites to their email, and those values in the
-- audit log. Logs a person.erased event.
CREATE OR REPLACE FUNCTION app_erase_person(p_person_id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_email text;
  v_invites text[];
BEGIN
  IF NOT app_has_role(array['owner', 'admin']) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT email INTO v_email FROM person WHERE id = p_person_id AND tenant_id = app_tenant() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'person_not_found' USING ERRCODE = 'P0002'; END IF;

  UPDATE person SET first_name = 'Erased', last_name = 'member', email = NULL, phone = NULL, dob = NULL,
                    custom_fields = '{}'::jsonb, user_id = NULL, erased_at = now(), updated_at = now()
   WHERE id = p_person_id;
  DELETE FROM person_sensitive WHERE person_id = p_person_id;
  IF v_email IS NOT NULL THEN
    WITH d AS (DELETE FROM invite WHERE tenant_id = app_tenant() AND lower(email) = lower(v_email) RETURNING id::text)
    SELECT array_agg(id) INTO v_invites FROM d;
  END IF;

  PERFORM set_config('app.audit_erasing', 'on', true);
  UPDATE audit_log SET changes = app_audit_erase_keys(changes, array['first_name', 'last_name', 'email', 'phone', 'dob', 'custom_fields'])
   WHERE tenant_id = app_tenant() AND table_name = 'person' AND row_id = p_person_id::text AND changes IS NOT NULL;
  IF v_invites IS NOT NULL THEN
    UPDATE audit_log SET changes = app_audit_erase_keys(changes, array['email'])
     WHERE tenant_id = app_tenant() AND table_name = 'invite' AND row_id = ANY (v_invites) AND changes IS NOT NULL;
  END IF;
  PERFORM set_config('app.audit_erasing', '', true);

  PERFORM app_audit_event('person.erased', 'person', p_person_id::text,
                          jsonb_build_object('invites_removed', coalesce(cardinality(v_invites), 0)));
END $$;
--> statement-breakpoint
-- Gyms where the caller is the only owner. A login can't be deleted while it
-- is, or the gym would be left with nobody in charge.
CREATE OR REPLACE FUNCTION app_sole_owner_gyms() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.name FROM role_assignment ra JOIN tenant t ON t.id = ra.tenant_id
   WHERE ra.user_id = app_user() AND ra.role = 'owner'
     AND NOT EXISTS (SELECT 1 FROM role_assignment o
                      WHERE o.tenant_id = ra.tenant_id AND o.role = 'owner' AND o.user_id <> ra.user_id)
   ORDER BY t.name
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_erase_person(uuid), app_sole_owner_gyms(), app_audit_erase_keys(jsonb, text[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_erase_person(uuid), app_sole_owner_gyms() TO gymcrm_app;
